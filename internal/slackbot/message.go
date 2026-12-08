package slackbot

import (
	"fmt"
	"regexp"
	"strings"

	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	"github.com/slack-go/slack"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// Identifiers of the interactive elements. Those tracker-slack used are kept,
// so that its messages still answer.
const (
	actionEdit    = "action-edit"
	actionApprove = "action-approvers"
	actionReject  = "action-reject"
	actionClose   = "incident-action-close"
	actionStatus  = "action"

	// statusBlock is followed by the event id.
	statusBlock = "status:"
)

// Slack refuses a section longer than 3000 characters.
const maxDescription = 2000

type typeView struct{ emoji, label string }

var typeViews = map[eventv1.Type]typeView{
	eventv1.Type_deployment: {"🚀", "Deployment"},
	eventv1.Type_operation:  {"⚙️", "Operation"},
	eventv1.Type_drift:      {"🔀", "Drift"},
	eventv1.Type_incident:   {"🔥", "Incident"},
	eventv1.Type_rpa_usage:  {"🤖", "RPA usage"},
}

type environmentView struct {
	env          eventv1.Environment
	emoji, label string
}

// environmentViews is the display order of the environments.
var environmentViews = []environmentView{
	{eventv1.Environment_production, "🔴", "Production"},
	{eventv1.Environment_mco, "🔴", "MCO"},
	{eventv1.Environment_preproduction, "🟡", "Pre-production"},
	{eventv1.Environment_recette, "🔵", "Recette"},
	{eventv1.Environment_UAT, "🔵", "UAT"},
	{eventv1.Environment_TNR, "🔵", "TNR"},
	{eventv1.Environment_integration, "🟢", "Integration"},
	{eventv1.Environment_development, "🟢", "Development"},
	{eventv1.Environment_ENVIRONMENT_UNSPECIFIED, "⚪", "No environment"},
}

func environmentOf(env eventv1.Environment) environmentView {
	for _, v := range environmentViews {
		if v.env == env {
			return v
		}
	}
	return environmentViews[len(environmentViews)-1]
}

// step is a choice of the status menu. A step without a status only leaves a
// trace in the history of the event.
type step struct {
	value, label, emoji, done string
	status                    eventv1.Status
}

var steps = []step{
	{value: "in_progress", label: "In progress", emoji: "arrows_counterclockwise", done: "In progress", status: eventv1.Status_in_progress},
	{value: "pause", label: "Pause", emoji: "double_vertical_bar", done: "Paused"},
	{value: "post_poned", label: "Postpone", emoji: "calendar", done: "Postponed"},
	{value: "cancelled", label: "Cancel", emoji: "x", done: "Cancelled", status: eventv1.Status_failure},
	{value: "done", label: "Done", emoji: "white_check_mark", done: "Done", status: eventv1.Status_done},
	{value: "close", label: "Close", emoji: "white_check_mark", done: "Closed", status: eventv1.Status_close},
}

func stepOf(value string) (step, bool) {
	for _, s := range steps {
		if s.value == value {
			return s, true
		}
	}
	return step{}, false
}

// stepsFor lists the choices offered on an event type.
func stepsFor(t eventv1.Type) []string {
	if t == eventv1.Type_drift || t == eventv1.Type_incident {
		return []string{"in_progress", "done", "close"}
	}
	return []string{"in_progress", "pause", "post_poned", "cancelled", "done"}
}

// statusFor is the Tracker status of a step. A deployment, an operation or a
// robot run that is done succeeded.
func (s step) statusFor(t eventv1.Type) eventv1.Status {
	if s.value == "done" && t != eventv1.Type_drift && t != eventv1.Type_incident {
		return eventv1.Status_success
	}
	return s.status
}

var escaper = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;")

// escape keeps a text written by a user from being read as Slack markup, such
// as <!channel>.
func escape(s string) string { return escaper.Replace(s) }

var userID = regexp.MustCompile(`^[UW][A-Z0-9]{8,}$`)

// mention turns a Slack user id into a mention; any other name stays a text.
func mention(name string) string {
	if userID.MatchString(name) {
		return "<@" + name + ">"
	}
	return escape(name)
}

func truncate(s string, limit int) string {
	if r := []rune(s); len(r) > limit {
		return string(r[:limit]) + "…"
	}
	return s
}

func (b *Bot) date(ts *timestamppb.Timestamp, layout string) string {
	return ts.AsTime().In(b.cfg.Location).Format(layout)
}

func plain(text string) *slack.TextBlockObject {
	return slack.NewTextBlockObject(slack.PlainTextType, text, true, false)
}

// summary is the text of the message of an event.
func (b *Bot) summary(e *eventv1.Event) string {
	a := e.GetAttributes()
	view := typeViews[a.GetType()]
	env := environmentOf(a.GetEnvironment())
	lines := []string{fmt.Sprintf("%s *%s: %s*", view.emoji, view.label, escape(truncate(e.GetTitle(), 300))), ""}
	add := func(label, value string) {
		if value != "" {
			lines = append(lines, label+" "+value)
		}
	}
	yes := func(v bool) string {
		if v {
			return "Yes"
		}
		return "No"
	}

	add(statusEmoji(a.GetStatus())+" *Status:*", statusLabel(a.GetStatus()))
	add("📦 *Project:*", escape(a.GetService()))
	if a.GetStartDate() != nil {
		add("📅 *Start:*", b.date(a.GetStartDate(), "2006-01-02 15:04 MST"))
	}
	if a.GetEndDate() != nil && (a.GetType() == eventv1.Type_deployment || a.GetType() == eventv1.Type_operation) {
		add("📅 *End:*", b.date(a.GetEndDate(), "2006-01-02 15:04 MST"))
	}
	add(env.emoji+" *Environment:*", env.label)
	if a.GetPriority() != eventv1.Priority_PRIORITY_UNSPECIFIED {
		add("⚡ *Priority:*", a.GetPriority().String())
	}
	add("💥 *User impact:*", yes(a.GetImpact()))
	add("👤 *Owner:*", mention(a.GetOwner()))
	for _, team := range a.GetNotifications() {
		switch strings.ToLower(team) {
		case notifyRelease:
			add("🔔 *Notification:*", "@release-team")
		case notifySupport:
			add("🔔 *Notification:*", "@team-support")
		}
	}
	people := make([]string, 0, len(a.GetStakeHolders()))
	for _, name := range a.GetStakeHolders() {
		people = append(people, mention(name))
	}
	add("🎯 *Stakeholders:*", truncate(strings.Join(people, ", "), 300))
	add("🎫 *Ticket:*", escape(truncate(e.GetLinks().GetTicket(), 200)))
	add("🔗 *Pull request:*", escape(truncate(e.GetLinks().GetPullRequestLink(), 200)))
	if a.GetMessage() != "" {
		lines = append(lines, "📝 *Description:*", truncate(escape(a.GetMessage()), maxDescription))
	}
	return strings.Join(lines, "\n")
}

// message builds the message of an event: its summary, buttons and status menu.
func (b *Bot) message(e *eventv1.Event) []slack.MsgOption {
	id := e.GetMetadata().GetId()
	t := e.GetAttributes().GetType()
	button := func(action, label string) slack.BlockElement {
		return slack.NewButtonBlockElement(action, id, plain(label))
	}

	buttons := []slack.BlockElement{button(actionEdit, ":pencil: Edit")}
	switch t {
	case eventv1.Type_deployment, eventv1.Type_operation:
		buttons = append(buttons, button(actionApprove, ":ok: Approve"), button(actionReject, ":x: Reject"))
	case eventv1.Type_incident:
		buttons = append(buttons, button(actionClose, ":white_check_mark: Close"))
	}

	var options []*slack.OptionBlockObject
	for _, value := range stepsFor(t) {
		s, _ := stepOf(value)
		options = append(options, slack.NewOptionBlockObject(s.value, plain(":"+s.emoji+": "+s.label), nil))
	}

	return []slack.MsgOption{
		// Read by notifications and screen readers.
		slack.MsgOptionText(escape(typeViews[t].label+": "+truncate(e.GetTitle(), 300)), false),
		slack.MsgOptionBlocks(
			slack.NewSectionBlock(slack.NewTextBlockObject(slack.MarkdownType, truncate(b.summary(e), 2990), false, false), nil, nil),
			slack.NewActionBlock("", buttons...),
			slack.NewActionBlock(statusBlock+id, slack.NewOptionsSelectBlockElement(slack.OptTypeStatic, plain("Change status"), actionStatus, options...)),
		),
	}
}

// statusLabel writes a status for people: in_progress becomes In progress.
func statusLabel(s eventv1.Status) string {
	if s == eventv1.Status_STATUS_UNSPECIFIED {
		return ""
	}
	label := strings.ReplaceAll(s.String(), "_", " ")
	return strings.ToUpper(label[:1]) + label[1:]
}

// statusReaction is the reaction the bot leaves on a message for a status.
func statusReaction(s eventv1.Status) string {
	switch s {
	case eventv1.Status_start, eventv1.Status_in_progress:
		return "arrows_counterclockwise"
	case eventv1.Status_success, eventv1.Status_done, eventv1.Status_close:
		return "white_check_mark"
	case eventv1.Status_failure, eventv1.Status_error:
		return "x"
	case eventv1.Status_planned:
		return "calendar"
	}
	return ""
}

func statusEmoji(s eventv1.Status) string {
	switch s {
	case eventv1.Status_failure, eventv1.Status_error:
		return "❌"
	case eventv1.Status_success, eventv1.Status_done, eventv1.Status_close:
		return "✅"
	case eventv1.Status_start, eventv1.Status_in_progress:
		return "🔄"
	case eventv1.Status_warning:
		return "⚠️"
	case eventv1.Status_planned, eventv1.Status_waiting_approval:
		return "⏳"
	default:
		return "📋"
	}
}

// link points to the Slack message of an event, when it is known.
func (b *Bot) link(e *eventv1.Event) string {
	channel, ts, ok := strings.Cut(e.GetMetadata().GetSlackId(), "-")
	if !ok || b.cfg.Workspace == "" {
		return ""
	}
	return fmt.Sprintf(" <https://%s.slack.com/archives/%s/p%s|thread>", b.cfg.Workspace, channel, strings.ReplaceAll(ts, ".", ""))
}

// digest lists the events of the day by environment, then by project.
func (b *Bot) digest(events []*eventv1.Event) string {
	if len(events) == 0 {
		return ":calendar: No Tracker event today"
	}
	var out strings.Builder
	out.WriteString(":calendar: *Tracker events today*\n")
	for _, env := range environmentViews {
		byService := map[string][]*eventv1.Event{}
		var services []string
		for _, e := range events {
			if e.GetAttributes().GetEnvironment() != env.env {
				continue
			}
			service := e.GetAttributes().GetService()
			if byService[service] == nil {
				services = append(services, service)
			}
			byService[service] = append(byService[service], e)
		}
		if len(services) == 0 {
			continue
		}
		fmt.Fprintf(&out, "\n*%s %s*\n", env.emoji, env.label)
		for _, service := range services {
			name := service
			if name == "" {
				name = "No project"
			}
			fmt.Fprintf(&out, "  *%s*\n", escape(name))
			for _, e := range byService[service] {
				fmt.Fprintf(&out, "    - %s %s %s%s\n", statusEmoji(e.GetAttributes().GetStatus()), b.date(e.GetAttributes().GetStartDate(), "15:04"), escape(truncate(e.GetTitle(), 150)), b.link(e))
			}
		}
	}
	return out.String()
}
