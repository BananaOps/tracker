package slackbot

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"

	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	"github.com/grpc-ecosystem/grpc-gateway/v2/runtime"
	"github.com/slack-go/slack"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// PathPrefix is where Slack sends its requests. The paths are those of
// tracker-slack: only the host changes in the settings of the Slack app.
const PathPrefix = "/slack/"

const maxBody = 1 << 20

var commands = map[string]eventv1.Type{
	"/deployment": eventv1.Type_deployment,
	"/operation":  eventv1.Type_operation,
	"/drift":      eventv1.Type_drift,
	"/incident":   eventv1.Type_incident,
	"/rpa_usage":  eventv1.Type_rpa_usage,
}

// legacyEdit maps the edit buttons of the messages tracker-slack posted.
var legacyEdit = map[string]bool{
	"deployment-action-edit": true,
	"operation-action-edit":  true,
	"drift-action-edit":      true,
	"incident-action-edit":   true,
	"rpa-action-edit":        true,
}

// Register adds the endpoints Slack calls.
func (b *Bot) Register(mux *runtime.ServeMux) error {
	for path, handler := range map[string]http.HandlerFunc{
		"command":                  b.handleCommand,
		"interactive_api_endpoint": b.handleInteraction,
		"option-load-endpoint":     b.handleOptions,
	} {
		if err := mux.HandlePath(http.MethodPost, PathPrefix+path, func(w http.ResponseWriter, r *http.Request, _ map[string]string) {
			b.verified(handler)(w, r)
		}); err != nil {
			return err
		}
	}
	return nil
}

// verified only lets through the requests signed by Slack.
func (b *Bot) verified(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
		if err != nil {
			http.Error(w, "request too large", http.StatusRequestEntityTooLarge)
			return
		}
		verifier, err := slack.NewSecretsVerifier(r.Header, b.cfg.SigningSecret)
		if err == nil {
			_, _ = verifier.Write(body) // a hash never fails to write
			err = verifier.Ensure()
		}
		if err != nil {
			// The error holds the signature that was expected: keep it out of the logs.
			slog.Warn("slack: request with an invalid signature refused", "path", r.URL.Path)
			http.Error(w, "invalid signature", http.StatusUnauthorized)
			return
		}
		r.Body = io.NopCloser(bytes.NewReader(body))
		next(w, r)
	}
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(v); err != nil {
		slog.Error("slack: response not written", "error", err)
	}
}

// reply answers a slash command in the channel, or to the caller alone.
func reply(w http.ResponseWriter, inChannel bool, text string) {
	visibility := slack.ResponseTypeEphemeral
	if inChannel {
		visibility = slack.ResponseTypeInChannel
	}
	writeJSON(w, map[string]string{"response_type": visibility, "text": text})
}

func (b *Bot) handleCommand(w http.ResponseWriter, r *http.Request) {
	cmd, err := slack.SlashCommandParse(r)
	if err != nil {
		http.Error(w, "invalid command", http.StatusBadRequest)
		return
	}
	if cmd.Command == "/today" {
		events, err := b.today(r.Context())
		if err != nil {
			slog.Error("slack: cannot list the events of the day", "error", err)
			reply(w, false, ":x: The events could not be loaded. Try again in a moment.")
			return
		}
		reply(w, true, b.digest(events))
		return
	}
	eventType, ok := commands[cmd.Command]
	if !ok {
		reply(w, false, "Unknown command "+escape(cmd.Command))
		return
	}
	if _, err := b.api.OpenViewContext(r.Context(), cmd.TriggerID, b.form(r.Context(), callbackCreate, formMetadata{Type: eventType}, nil)); err != nil {
		slog.Error("slack: form not opened", "command", cmd.Command, "error", err)
		reply(w, false, ":x: The form could not be opened. Try again in a moment.")
	}
}

func parseInteraction(r *http.Request) (slack.InteractionCallback, error) {
	var i slack.InteractionCallback
	err := json.Unmarshal([]byte(r.FormValue("payload")), &i)
	return i, err
}

// handleOptions searches the projects, for catalogs of more than 100 of them.
func (b *Bot) handleOptions(w http.ResponseWriter, r *http.Request) {
	i, err := parseInteraction(r)
	if err != nil || i.ActionID != projectAction {
		http.Error(w, "invalid request", http.StatusBadRequest)
		return
	}
	names, err := b.projects(r.Context(), i.Value)
	if err != nil {
		slog.Error("slack: cannot search the projects", "error", err)
	}
	options := []*slack.OptionBlockObject{}
	for _, name := range names[:min(len(names), maxOptions)] {
		options = append(options, option(name, name))
	}
	writeJSON(w, map[string]any{"options": options})
}

func (b *Bot) handleInteraction(w http.ResponseWriter, r *http.Request) {
	i, err := parseInteraction(r)
	if err != nil {
		http.Error(w, "invalid payload", http.StatusBadRequest)
		return
	}
	switch i.Type {
	case slack.InteractionTypeViewSubmission:
		if err := b.submit(r.Context(), i); err != nil {
			slog.Error("slack: form refused", "callback", i.View.CallbackID, "error", err)
			// Shown under the first field; the form stays open.
			writeJSON(w, slack.NewErrorsViewSubmissionResponse(map[string]string{fieldTitle: errorText(err, 140)}))
		}
	case slack.InteractionTypeBlockActions:
		b.act(r.Context(), i)
	}
}

// errorText is the message of a refused call, without its gRPC code.
func errorText(err error, limit int) string {
	if s, ok := status.FromError(err); ok {
		return truncate(s.Message(), limit)
	}
	return truncate(err.Error(), limit)
}

func encodeMetadata(m formMetadata) string {
	raw, err := json.Marshal(m)
	if err != nil { // strings and an integer always encode
		return ""
	}
	return string(raw)
}

// submit saves a form.
func (b *Bot) submit(ctx context.Context, i slack.InteractionCallback) error {
	var meta formMetadata
	if err := json.Unmarshal([]byte(i.View.PrivateMetadata), &meta); err != nil || i.View.State == nil {
		return errors.New("this form is no longer valid, open it again")
	}
	form := values(i.View.State.Values)
	if i.View.CallbackID == callbackJustify {
		return b.submitJustification(ctx, i, meta, form)
	}
	if i.View.CallbackID == callbackEdit {
		return b.submitEdit(ctx, i, meta, form)
	}

	now := b.now()
	req := &eventv1.CreateEventRequest{
		Attributes: &eventv1.EventAttributes{
			Type:      meta.Type,
			Source:    "slack",
			Status:    eventv1.Status_planned,
			Owner:     i.User.Name,
			StartDate: timestamppb.New(now),
		},
		Links: &eventv1.EventLinks{},
	}
	if meta.Type == eventv1.Type_drift || meta.Type == eventv1.Type_incident {
		req.Attributes.Status = eventv1.Status_open
	}
	if meta.Type == eventv1.Type_rpa_usage {
		req.Attributes.Status = eventv1.Status_start
	}
	form.fill(&req.Title, req.Attributes, req.Links)
	if err := checkDates(req.Attributes); err != nil {
		return err
	}
	if req.Attributes.EndDate == nil && meta.Type != eventv1.Type_incident && meta.Type != eventv1.Type_drift {
		req.Attributes.EndDate = timestamppb.New(req.Attributes.StartDate.AsTime().Add(time.Hour))
	}
	r, err := b.events.CreateEvent(b.call(ctx, eventv1.EventService_CreateEvent_FullMethodName, i.User.Name), req)
	if err != nil {
		return err
	}
	b.background("post a new event", func(ctx context.Context) error {
		_, err := b.post(ctx, r.GetEvent())
		return err
	})
	return nil
}

func (b *Bot) submitEdit(ctx context.Context, i slack.InteractionCallback, meta formMetadata, form values) error {
	e, err := b.eventOf(ctx, meta.EventID, meta.Channel, meta.TS)
	if err != nil {
		return err
	}
	updated, err := b.update(ctx, e, i.User.Name, func(req *eventv1.UpdateEventRequest) error {
		form.fill(&req.Title, req.Attributes, req.Links)
		return checkDates(req.Attributes)
	})
	if err != nil {
		return err
	}
	b.background("tell about an edit", func(ctx context.Context) error {
		// EventUpdated refreshes the message, except those of tracker-slack,
		// whose channel is only known here.
		if updated.GetMetadata().GetSlackId() != slackID(meta.Channel, meta.TS) {
			if _, _, _, err := b.api.UpdateMessageContext(ctx, meta.Channel, meta.TS, b.message(updated)...); err != nil {
				return fmt.Errorf("update message: %w", err)
			}
		}
		return b.thread(ctx, meta.Channel, meta.TS, ":pencil: Edited by <@"+i.User.ID+">")
	})
	return nil
}

func checkDates(a *eventv1.EventAttributes) error {
	if a.GetStartDate() != nil && a.GetEndDate() != nil && a.GetEndDate().AsTime().Before(a.GetStartDate().AsTime()) {
		return errors.New("the end date is before the start date")
	}
	return nil
}

// act handles the buttons and the status menu of a message.
func (b *Bot) act(ctx context.Context, i slack.InteractionCallback) {
	channel, ts := i.Channel.ID, i.Message.Timestamp
	for _, action := range i.ActionCallback.BlockActions {
		// Old messages carry no event id: their button value is a constant.
		id := ""
		if suffix, ok := strings.CutPrefix(action.BlockID, statusBlock); ok {
			id = suffix
		} else if action.Value != "click_me_123" {
			id = action.Value
		}

		if action.ActionID == actionEdit || legacyEdit[action.ActionID] {
			// The trigger expires after three seconds: open the form now.
			if err := b.openEdit(ctx, i.TriggerID, id, channel, ts); err != nil {
				b.complain(i, err)
			}
			continue
		}

		b.background("apply a message action", func(ctx context.Context) error {
			err := b.apply(ctx, *action, id, i)
			if err != nil {
				b.complain(i, err)
			}
			return err
		})
	}
}

func (b *Bot) openEdit(ctx context.Context, trigger, id, channel, ts string) error {
	e, err := b.eventOf(ctx, id, channel, ts)
	if err != nil {
		return err
	}
	meta := formMetadata{Type: e.GetAttributes().GetType(), EventID: e.GetMetadata().GetId(), Channel: channel, TS: ts}
	_, err = b.api.OpenViewContext(ctx, trigger, b.form(ctx, callbackEdit, meta, e))
	return err
}

func (b *Bot) apply(ctx context.Context, action slack.BlockAction, id string, i slack.InteractionCallback) error {
	e, err := b.eventOf(ctx, id, i.Channel.ID, i.Message.Timestamp)
	if err != nil {
		return err
	}

	var chosen step
	switch action.ActionID {
	case actionApprove:
		return b.review(ctx, e, i, eventv1.ChangeType_approved, "ok", "Approved")
	case actionReject:
		return b.review(ctx, e, i, eventv1.ChangeType_rejected, "x", "Rejected")
	case actionClose:
		chosen, _ = stepOf("close")
	case actionStatus:
		var ok bool
		if chosen, ok = stepOf(action.SelectedOption.Value); !ok {
			return fmt.Errorf("unknown status %q", action.SelectedOption.Value)
		}
	default:
		return fmt.Errorf("unknown action %q", action.ActionID)
	}

	if target := chosen.statusFor(e.GetAttributes().GetType()); target != eventv1.Status_STATUS_UNSPECIFIED {
		err = b.setStatus(ctx, e, i.User.Name, target, "")
		// A strict freeze asks why. The trigger is still fresh.
		if status.Code(err) == codes.FailedPrecondition {
			meta := formMetadata{EventID: e.GetMetadata().GetId(), Channel: i.Channel.ID, TS: i.Message.Timestamp, Step: chosen.value}
			_, err = b.api.OpenViewContext(ctx, i.TriggerID, justificationForm(meta, errorText(err, 1000)))
			return err
		}
	} else {
		err = b.record(ctx, e, i.User.Name, eventv1.ChangeType_commented, chosen.done)
	}
	if err != nil {
		return err
	}
	return b.mark(ctx, i, chosen.emoji, chosen.done)
}

func (b *Bot) setStatus(ctx context.Context, e *eventv1.Event, user string, target eventv1.Status, justification string) error {
	_, err := b.update(ctx, e, user, func(req *eventv1.UpdateEventRequest) error {
		req.Attributes.Status = target
		req.FreezeJustification = justification
		return nil
	})
	return err
}

// submitJustification applies the status a strict freeze had refused.
func (b *Bot) submitJustification(ctx context.Context, i slack.InteractionCallback, meta formMetadata, form values) error {
	chosen, ok := stepOf(meta.Step)
	if !ok {
		return fmt.Errorf("unknown status %q", meta.Step)
	}
	e, err := b.eventOf(ctx, meta.EventID, meta.Channel, meta.TS)
	if err != nil {
		return err
	}
	why, _ := form.get(fieldTitle)
	if err := b.setStatus(ctx, e, i.User.Name, chosen.statusFor(e.GetAttributes().GetType()), why.Value); err != nil {
		return err
	}
	i.Channel.ID, i.Message.Timestamp = meta.Channel, meta.TS
	b.background("tell about a justified start", func(ctx context.Context) error {
		return b.mark(ctx, i, chosen.emoji, chosen.done+" despite a freeze ("+escape(truncate(why.Value, 300))+")")
	})
	return nil
}

func (b *Bot) review(ctx context.Context, e *eventv1.Event, i slack.InteractionCallback, change eventv1.ChangeType, emoji, label string) error {
	if err := b.record(ctx, e, i.User.Name, change, label+" from Slack"); err != nil {
		return err
	}
	return b.mark(ctx, i, emoji, label)
}

func (b *Bot) record(ctx context.Context, e *eventv1.Event, user string, change eventv1.ChangeType, comment string) error {
	_, err := b.events.AddChangelogEntry(b.call(ctx, eventv1.EventService_AddChangelogEntry_FullMethodName, user), &eventv1.AddChangelogEntryRequest{
		Id:    e.GetMetadata().GetId(),
		Entry: &eventv1.ChangelogEntry{User: user, ChangeType: change, Comment: comment},
	})
	return err
}

// mark tells the thread what happened and shows it as a reaction.
func (b *Bot) mark(ctx context.Context, i slack.InteractionCallback, emoji, label string) error {
	if err := b.thread(ctx, i.Channel.ID, i.Message.Timestamp, fmt.Sprintf(":%s: %s by <@%s>", emoji, label, i.User.ID)); err != nil {
		return err
	}
	return b.react(ctx, i.Channel.ID, i.Message.Timestamp, emoji)
}

// react leaves emoji as the only reaction of the bot on a message.
func (b *Bot) react(ctx context.Context, channel, ts, emoji string) error {
	item := slack.NewRefToMessage(channel, ts)
	b.clearReactions(ctx, item, emoji)
	if err := b.api.AddReactionContext(ctx, emoji, item); err != nil && err.Error() != "already_reacted" {
		return fmt.Errorf("add reaction: %w", err)
	}
	return nil
}

// botReactions are the reactions the bot leaves, or tracker-slack left.
var botReactions = []string{
	"arrows_counterclockwise", "double_vertical_bar", "calendar", "x", "white_check_mark", "ok",
	"loading", "hourglass_flowing_sand", "pencil",
}

// clearReactions removes the reactions of the bot, except keep: it leaves one
// at a time. People react too, sometimes with the same emoji. Slack only lets
// the bot remove its own and answers no_reaction for the others, which must
// not stop the update.
func (b *Bot) clearReactions(ctx context.Context, item slack.ItemRef, keep string) {
	candidates := botReactions
	// The message of the interaction may be out of date: ask for the current
	// reactions. Without the reactions:read scope, try every known one.
	if current, err := b.api.GetReactionsContext(ctx, item, slack.GetReactionsParameters{Full: true}); err != nil {
		slog.Warn("slack: cannot read the reactions, is the reactions:read scope missing?", "error", err)
	} else {
		candidates = nil
		for _, reaction := range current.Reactions {
			if slices.Contains(botReactions, reaction.Name) {
				candidates = append(candidates, reaction.Name)
			}
		}
	}
	for _, name := range candidates {
		if name == keep {
			continue
		}
		if err := b.api.RemoveReactionContext(ctx, name, item); err != nil && err.Error() != "no_reaction" {
			slog.Warn("slack: reaction not removed", "reaction", name, "error", err)
		}
	}
}

func (b *Bot) thread(ctx context.Context, channel, ts, text string) error {
	if _, _, err := b.api.PostMessageContext(ctx, channel, slack.MsgOptionText(text, false), slack.MsgOptionTS(ts)); err != nil {
		return fmt.Errorf("reply in thread: %w", err)
	}
	return nil
}

// complain tells the user, and only them, that their action failed.
func (b *Bot) complain(i slack.InteractionCallback, cause error) {
	slog.Error("slack: action failed", "user", i.User.Name, "error", cause)
	b.background("report a failed action", func(ctx context.Context) error {
		_, err := b.api.PostEphemeralContext(ctx, i.Channel.ID, i.User.ID, slack.MsgOptionText(":x: Tracker could not do that: "+escape(errorText(cause, 1000)), false))
		return err
	})
}
