package slackbot

import (
	"context"
	"log/slog"
	"net/url"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	"github.com/slack-go/slack"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const (
	callbackCreate = "event-create"
	callbackEdit   = "event-edit"
	// callbackJustify starts an event during a strict freeze
	callbackJustify = "event-justify"

	notifyRelease = "release"
	notifySupport = "support"

	// Every field has the same action id, the block id tells them apart.
	fieldAction = "value"

	// The search of an external menu is recognized by its action id.
	projectAction = "project"

	// Above this, Slack needs a menu with a search.
	maxOptions = 100
)

// Block ids of the form.
const (
	fieldTitle        = "title"
	fieldProject      = "project"
	fieldEnvironment  = "environment"
	fieldPriority     = "priority"
	fieldImpact       = "impact"
	fieldNotify       = "notify"
	fieldStart        = "start"
	fieldEnd          = "end"
	fieldStakeholders = "stakeholders"
	fieldTicket       = "ticket"
	fieldPullRequest  = "pull_request"
	fieldDescription  = "description"
)

// formMetadata travels with the form: what it edits, or what it creates.
type formMetadata struct {
	Type    eventv1.Type `json:"type"`
	EventID string       `json:"event_id,omitempty"`
	Channel string       `json:"channel,omitempty"`
	TS      string       `json:"ts,omitempty"`
	// Step is the status a freeze refused, for callbackJustify.
	Step string `json:"step,omitempty"`
}

func input(block, label string, optional bool, element slack.BlockElement) *slack.InputBlock {
	in := slack.NewInputBlock(block, plain(label), nil, element)
	in.Optional = optional
	return in
}

func option(value, label string) *slack.OptionBlockObject {
	return slack.NewOptionBlockObject(value, plain(label), nil)
}

func selectInput(block, label, current string, options ...*slack.OptionBlockObject) *slack.InputBlock {
	element := slack.NewOptionsSelectBlockElement(slack.OptTypeStatic, nil, fieldAction, options...)
	for _, o := range options {
		if o.Value == current {
			element.InitialOption = o
		}
	}
	return input(block, label, false, element)
}

func textInput(block, label, value string, optional, multiline bool) *slack.InputBlock {
	element := slack.NewPlainTextInputBlockElement(nil, fieldAction)
	element.Multiline = multiline
	element.InitialValue = value
	return input(block, label, optional, element)
}

func urlInput(block, label, value string) *slack.InputBlock {
	element := slack.NewURLTextInputBlockElement(nil, fieldAction)
	// Slack refuses the whole form when an initial URL is not one: a ticket
	// may be a bare key (PROJ-12). fill keeps it when the field stays empty.
	if isURL(value) {
		element.InitialValue = value
	}
	return input(block, label, true, element)
}

func dateInput(block, label string, value *timestamppb.Timestamp, fallback time.Time) *slack.InputBlock {
	element := slack.NewDateTimePickerBlockElement(fieldAction)
	element.InitialDateTime = fallback.Unix()
	if value != nil {
		element.InitialDateTime = value.AsTime().Unix()
	}
	return input(block, label, block == fieldEnd, element)
}

func (b *Bot) projectInput(ctx context.Context, current string) *slack.InputBlock {
	names, err := b.projects(ctx, "")
	if err != nil {
		slog.Error("slack: cannot list the projects", "error", err)
	}
	if len(names) == 0 {
		return textInput(fieldProject, "📦 Project", current, false, false)
	}
	// The service of an event may not be a project of the catalog: offer it
	// too, so that an edit keeps it. Slack limits an option to 75 characters.
	if current != "" && len(current) <= 75 && !slices.Contains(names, current) {
		names = append(names, current)
	}
	var element *slack.SelectBlockElement
	if len(names) > maxOptions {
		element = slack.NewOptionsSelectBlockElement(slack.OptTypeExternal, plain("Search a project"), projectAction)
		minLength := 2
		element.MinQueryLength = &minLength
	} else {
		options := make([]*slack.OptionBlockObject, 0, len(names))
		for _, name := range names {
			options = append(options, option(name, name))
		}
		element = slack.NewOptionsSelectBlockElement(slack.OptTypeStatic, plain("Choose a project"), projectAction, options...)
	}
	if slices.Contains(names, current) {
		element.InitialOption = option(current, current)
	}
	return input(fieldProject, "📦 Project", false, element)
}

// form builds the modal of an event type, filled with e.
func (b *Bot) form(ctx context.Context, callback string, meta formMetadata, e *eventv1.Event) slack.ModalViewRequest {
	a := e.GetAttributes()
	t := meta.Type
	change := t == eventv1.Type_deployment || t == eventv1.Type_operation

	environment := a.GetEnvironment()
	if environment == eventv1.Environment_ENVIRONMENT_UNSPECIFIED && e == nil {
		environment = eventv1.Environment_production
	}
	environments := make([]*slack.OptionBlockObject, 0, len(environmentViews))
	for _, v := range environmentViews {
		environments = append(environments, option(v.env.String(), v.emoji+" "+v.label))
	}
	priority := a.GetPriority()
	if priority == eventv1.Priority_PRIORITY_UNSPECIFIED {
		priority = eventv1.Priority_P3
	}

	blocks := []slack.Block{textInput(fieldTitle, "Summary", e.GetTitle(), false, false)}
	if t != eventv1.Type_rpa_usage {
		blocks = append(blocks, b.projectInput(ctx, a.GetService()))
	}
	blocks = append(blocks,
		selectInput(fieldEnvironment, "🌍 Environment", environment.String(), environments...),
		selectInput(fieldPriority, "⚡ Priority", priority.String(), option("P1", "P1"), option("P2", "P2"), option("P3", "P3"), option("P4", "P4"), option("P5", "P5")),
	)
	if t != eventv1.Type_drift && t != eventv1.Type_rpa_usage {
		impact := "no"
		if a.GetImpact() {
			impact = "yes"
		}
		blocks = append(blocks, selectInput(fieldImpact, "💥 Are users affected?", impact, option("no", "No"), option("yes", "Yes")))
	}
	if change {
		release, support := option(notifyRelease, "Release team"), option(notifySupport, "Support team")
		teams := slack.NewCheckboxGroupsBlockElement(fieldAction, release, support)
		for _, name := range a.GetNotifications() {
			switch strings.ToLower(name) {
			case notifyRelease:
				teams.InitialOptions = append(teams.InitialOptions, release)
			case notifySupport:
				teams.InitialOptions = append(teams.InitialOptions, support)
			}
		}
		blocks = append(blocks, input(fieldNotify, "🔔 Notify", true, teams))
	}
	if change || t == eventv1.Type_rpa_usage {
		blocks = append(blocks, dateInput(fieldStart, "📅 Start", a.GetStartDate(), b.now()))
	}
	if change {
		blocks = append(blocks, dateInput(fieldEnd, "📅 End", a.GetEndDate(), b.now().Add(time.Hour)))
	}
	if t != eventv1.Type_rpa_usage {
		people := slack.NewOptionsMultiSelectBlockElement(slack.MultiOptTypeUser, nil, fieldAction)
		for _, name := range a.GetStakeHolders() {
			if userID.MatchString(name) {
				people.InitialUsers = append(people.InitialUsers, name)
			}
		}
		blocks = append(blocks, input(fieldStakeholders, "🎯 Stakeholders", true, people), urlInput(fieldTicket, "🎫 Ticket URL", e.GetLinks().GetTicket()))
	}
	if change || t == eventv1.Type_drift {
		blocks = append(blocks, urlInput(fieldPullRequest, "🔗 Pull request URL", e.GetLinks().GetPullRequestLink()))
	}
	// Slack holds 3000 characters in a field. A longer description is left out
	// of the form, which then keeps it whole.
	if utf8.RuneCountInString(a.GetMessage()) <= 3000 {
		blocks = append(blocks, textInput(fieldDescription, "📝 Description", a.GetMessage(), t != eventv1.Type_incident && t != eventv1.Type_rpa_usage, true))
	}

	return slack.ModalViewRequest{
		Type:            slack.VTModal,
		CallbackID:      callback,
		PrivateMetadata: encodeMetadata(meta),
		Title:           plain(typeViews[t].label),
		Submit:          plain("Submit"),
		Close:           plain("Cancel"),
		Blocks:          slack.Blocks{BlockSet: blocks},
	}
}

// justificationForm asks why an event starts during a strict freeze.
func justificationForm(meta formMetadata, refusal string) slack.ModalViewRequest {
	return slack.ModalViewRequest{
		Type:            slack.VTModal,
		CallbackID:      callbackJustify,
		PrivateMetadata: encodeMetadata(meta),
		Title:           plain("Freeze in force"),
		Submit:          plain("Start anyway"),
		Close:           plain("Cancel"),
		Blocks: slack.Blocks{BlockSet: []slack.Block{
			slack.NewSectionBlock(slack.NewTextBlockObject(slack.PlainTextType, refusal, false, false), nil, nil),
			// The block id is where errors are shown, see handleInteraction.
			textInput(fieldTitle, "Justification", "", false, true),
		}},
	}
}

// values reads a submitted form. A block carries a single field.
type values map[string]map[string]slack.BlockAction

func (v values) get(block string) (slack.BlockAction, bool) {
	for _, action := range v[block] {
		return action, true
	}
	return slack.BlockAction{}, false
}

// fill copies a submitted form into an event. A field the form does not show
// keeps its value.
func (v values) fill(title *string, a *eventv1.EventAttributes, links *eventv1.EventLinks) {
	if f, ok := v.get(fieldTitle); ok {
		*title = strings.TrimSpace(f.Value)
	}
	if f, ok := v.get(fieldProject); ok {
		if service := strings.TrimSpace(f.SelectedOption.Value + f.Value); service != "" {
			a.Service = service
		}
	}
	if f, ok := v.get(fieldEnvironment); ok {
		a.Environment = eventv1.Environment(eventv1.Environment_value[f.SelectedOption.Value])
	}
	if f, ok := v.get(fieldPriority); ok {
		a.Priority = eventv1.Priority(eventv1.Priority_value[f.SelectedOption.Value])
	}
	if f, ok := v.get(fieldImpact); ok {
		a.Impact = f.SelectedOption.Value == "yes"
	}
	if f, ok := v.get(fieldNotify); ok {
		a.Notifications = keep(a.GetNotifications(), func(name string) bool {
			return !strings.EqualFold(name, notifyRelease) && !strings.EqualFold(name, notifySupport)
		})
		for _, o := range f.SelectedOptions {
			a.Notifications = append(a.Notifications, o.Value)
		}
	}
	if f, ok := v.get(fieldStart); ok && f.SelectedDateTime != 0 {
		a.StartDate = timestamppb.New(time.Unix(f.SelectedDateTime, 0))
	}
	if f, ok := v.get(fieldEnd); ok && f.SelectedDateTime != 0 {
		a.EndDate = timestamppb.New(time.Unix(f.SelectedDateTime, 0))
	}
	if f, ok := v.get(fieldStakeholders); ok {
		// Names typed in the web interface are not Slack users: keep them.
		a.StakeHolders = append(keep(a.GetStakeHolders(), func(name string) bool { return !userID.MatchString(name) }), f.SelectedUsers...)
	}
	setURL := func(block string, target *string) {
		if f, ok := v.get(block); ok && (f.Value != "" || isURL(*target)) {
			*target = strings.TrimSpace(f.Value)
		}
	}
	setURL(fieldTicket, &links.Ticket)
	setURL(fieldPullRequest, &links.PullRequestLink)
	if f, ok := v.get(fieldDescription); ok {
		a.Message = f.Value
	}
}

func keep(names []string, wanted func(string) bool) []string {
	var out []string
	for _, name := range names {
		if wanted(name) {
			out = append(out, name)
		}
	}
	return out
}

func isURL(s string) bool {
	u, err := url.ParseRequestURI(s)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != ""
}
