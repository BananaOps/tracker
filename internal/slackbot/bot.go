// Package slackbot connects Tracker to Slack: slash commands and forms to
// record events, buttons to follow them, a message for every event of the day
// and a daily digest.
//
// The bot runs inside Tracker and calls the services in process, as an
// integration principal. Anyone who can use the Slack commands can therefore
// write events, whatever AUTH_ANONYMOUS_PERMISSIONS says: the Slack workspace
// is the access boundary. Every request is authenticated by its signature.
package slackbot

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sort"
	"strings"
	"sync"
	"time"

	catalogv1 "github.com/bananaops/tracker/generated/proto/catalog/v1alpha1"
	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	"github.com/bananaops/tracker/internal/auth"
	"github.com/robfig/cron/v3"
	"github.com/slack-go/slack"
	"google.golang.org/protobuf/proto"
)

const (
	// taskTimeout bounds the work done after Slack got its answer.
	taskTimeout = 30 * time.Second
	// leaseTime is how long a replica keeps a scheduled task for itself. It
	// outlives taskTimeout, so that a slow post is not repeated elsewhere.
	leaseTime = 5 * time.Minute
)

// Events is the part of the event service the bot uses.
type Events interface {
	CreateEvent(context.Context, *eventv1.CreateEventRequest) (*eventv1.CreateEventResponse, error)
	UpdateEvent(context.Context, *eventv1.UpdateEventRequest) (*eventv1.UpdateEventResponse, error)
	GetEvent(context.Context, *eventv1.GetEventRequest) (*eventv1.GetEventResponse, error)
	SearchEvents(context.Context, *eventv1.SearchEventsRequest) (*eventv1.SearchEventsResponse, error)
	AddChangelogEntry(context.Context, *eventv1.AddChangelogEntryRequest) (*eventv1.AddChangelogEntryResponse, error)
	AddSlackId(context.Context, *eventv1.AddSlackIdRequest) (*eventv1.AddSlackIdResponse, error)
}

// Catalogs is the part of the catalog service the bot uses.
type Catalogs interface {
	ListCatalogs(context.Context, *catalogv1.ListCatalogsRequest) (*catalogv1.ListCatalogsResponse, error)
}

// Leases makes sure that a scheduled task runs on one replica only.
type Leases interface {
	Acquire(ctx context.Context, key string, d time.Duration) (bool, error)
	Release(ctx context.Context, key string) error
}

// RPCContext names the RPC an in-process call stands for, see server.RPCContext.
type RPCContext func(ctx context.Context, fullMethod string) context.Context

// Bot is the Slack integration of Tracker.
type Bot struct {
	cfg      Config
	api      *slack.Client
	events   Events
	catalogs Catalogs
	leases   Leases
	rpc      RPCContext
	now      func() time.Time
	tasks    sync.WaitGroup
}

// New builds the bot. cfg must be enabled.
func New(cfg Config, events Events, catalogs Catalogs, leases Leases, rpc RPCContext, opts ...slack.Option) *Bot {
	return &Bot{
		cfg:      cfg,
		api:      slack.New(cfg.BotToken, opts...),
		events:   events,
		catalogs: catalogs,
		leases:   leases,
		rpc:      rpc,
		now:      time.Now,
	}
}

// principal is the identity the bot calls the services with.
func principal() auth.Principal {
	return auth.Principal{
		Kind:        auth.KindIntegration,
		Username:    "slack",
		Permissions: auth.NewPermissionSet(auth.PermEventRead, auth.PermEventWrite, auth.PermCatalogRead),
		Scope:       auth.ScopeAll(),
	}
}

// call prepares the context of a service call made for a Slack user.
func (b *Bot) call(ctx context.Context, method, actor string) context.Context {
	ctx = auth.WithPrincipal(ctx, principal())
	if actor != "" {
		ctx = auth.WithActor(ctx, actor)
	}
	return b.rpc(ctx, method)
}

// Start schedules the recurring tasks until ctx is done.
func (b *Bot) Start(ctx context.Context) error {
	c := cron.New(cron.WithLocation(b.cfg.Location), cron.WithChain(cron.Recover(cron.DiscardLogger), cron.SkipIfStillRunning(cron.DiscardLogger)))
	if _, err := c.AddFunc("* * * * *", func() { b.Sync(ctx) }); err != nil {
		return err
	}
	if b.cfg.DigestSchedule != "" && b.cfg.Channels[eventv1.Type_deployment] != "" {
		if _, err := c.AddFunc(b.cfg.DigestSchedule, func() { b.postDigest(ctx) }); err != nil {
			return err
		}
	}
	c.Start()
	go func() {
		<-ctx.Done()
		c.Stop()
	}()
	return nil
}

// background runs work that outlives the request: Slack wants an answer within
// three seconds. A panic is contained, it must not take Tracker down.
func (b *Bot) background(task string, work func(ctx context.Context) error) {
	b.tasks.Add(1)
	go func() {
		defer b.tasks.Done()
		defer func() {
			if r := recover(); r != nil {
				slog.Error("slack: task panicked", "task", task, "panic", r)
			}
		}()
		ctx, cancel := context.WithTimeout(context.Background(), taskTimeout)
		defer cancel()
		if err := work(ctx); err != nil {
			slog.Error("slack: task failed", "task", task, "error", err)
		}
	}()
}

// Wait blocks until the background work is over. Each task is bounded by
// taskTimeout.
func (b *Bot) Wait() { b.tasks.Wait() }

// slackID identifies a message: its channel and its timestamp. The web
// interface turns it into a link. tracker-slack stored the timestamp alone.
func slackID(channel, ts string) string { return channel + "-" + ts }

// eventOf finds the event of a message: by the identifier the message carries,
// or by its Slack id for the messages tracker-slack posted.
func (b *Bot) eventOf(ctx context.Context, id, channel, ts string) (*eventv1.Event, error) {
	var keys []string
	if id != "" {
		keys = append(keys, id)
	}
	if ts != "" {
		keys = append(keys, slackID(channel, ts), ts)
	}
	err := errors.New("event not found")
	for _, key := range keys {
		var r *eventv1.GetEventResponse
		if r, err = b.events.GetEvent(b.call(ctx, eventv1.EventService_GetEvent_FullMethodName, ""), &eventv1.GetEventRequest{Id: key}); err == nil {
			return r.GetEvent(), nil
		}
	}
	return nil, err
}

// update saves an event, keeping everything change does not touch.
func (b *Bot) update(ctx context.Context, e *eventv1.Event, actor string, change func(*eventv1.UpdateEventRequest) error) (*eventv1.Event, error) {
	req := &eventv1.UpdateEventRequest{
		Id:         e.GetMetadata().GetId(),
		Title:      e.GetTitle(),
		Attributes: proto.Clone(e.GetAttributes()).(*eventv1.EventAttributes),
		Links: &eventv1.EventLinks{
			PullRequestLink: e.GetLinks().GetPullRequestLink(),
			Ticket:          e.GetLinks().GetTicket(),
		},
	}
	if err := change(req); err != nil {
		return nil, err
	}
	r, err := b.events.UpdateEvent(b.call(ctx, eventv1.EventService_UpdateEvent_FullMethodName, actor), req)
	return r.GetEvent(), err
}

// post publishes the message of an event and links them. It returns false when
// the type has no channel, or when another replica is posting it.
func (b *Bot) post(ctx context.Context, e *eventv1.Event) (bool, error) {
	channel := b.cfg.Channels[e.GetAttributes().GetType()]
	id := e.GetMetadata().GetId()
	if channel == "" {
		return false, nil
	}
	lease := "slack:event:" + id
	if ok, err := b.leases.Acquire(ctx, lease, leaseTime); err != nil || !ok {
		return false, err
	}
	release := func() {
		if err := b.leases.Release(context.WithoutCancel(ctx), lease); err != nil {
			slog.Warn("slack: lease not released", "event_id", id, "error", err)
		}
	}

	// Read again under the lease: the event may have been posted, edited or
	// deleted since it was listed.
	e, err := b.eventOf(ctx, id, "", "")
	if err != nil || e.GetMetadata().GetSlackId() != "" {
		release()
		return false, err
	}
	channelID, ts, err := b.api.PostMessageContext(ctx, channel, b.message(e)...)
	if err != nil {
		// Free at once: the next run tries again.
		release()
		return false, fmt.Errorf("post event %s to %s: %w", id, channel, err)
	}
	if _, err := b.events.AddSlackId(b.call(ctx, eventv1.EventService_AddSlackId_FullMethodName, ""), &eventv1.AddSlackIdRequest{Id: id, SlackId: slackID(channelID, ts)}); err != nil {
		return true, fmt.Errorf("link event %s to its message: %w", id, err)
	}
	release()
	return true, nil
}

// EventUpdated keeps the message of an event in line with it, wherever the
// change was made. The thread tells about a new status, unless it was chosen
// in Slack, where the answer to the action already says so.
func (b *Bot) EventUpdated(before, after *eventv1.Event, user, integration string) {
	// tracker-slack stored no channel: its messages cannot be changed.
	channel, ts, ok := strings.Cut(after.GetMetadata().GetSlackId(), "-")
	if !ok {
		return
	}
	id := after.GetMetadata().GetId()
	status := after.GetAttributes().GetStatus()
	tell := integration != principal().Username && before.GetAttributes().GetStatus() != status
	b.background("refresh a message", func(ctx context.Context) error {
		// Read again: updates may finish in another order.
		e, err := b.eventOf(ctx, id, "", "")
		if err != nil {
			return err
		}
		if _, _, _, err := b.api.UpdateMessageContext(ctx, channel, ts, b.message(e)...); err != nil {
			return fmt.Errorf("update message: %w", err)
		}
		if !tell {
			return nil
		}
		if err := b.thread(ctx, channel, ts, fmt.Sprintf("%s %s by %s", statusEmoji(status), statusLabel(status), mention(user))); err != nil {
			return err
		}
		if emoji := statusReaction(status); emoji != "" {
			return b.react(ctx, channel, ts, emoji)
		}
		return nil
	})
}

// today returns the events starting today, in the configured time zone.
func (b *Bot) today(ctx context.Context) ([]*eventv1.Event, error) {
	now := b.now().In(b.cfg.Location)
	start := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, b.cfg.Location)
	r, err := b.events.SearchEvents(b.call(ctx, eventv1.EventService_SearchEvents_FullMethodName, ""), &eventv1.SearchEventsRequest{
		StartDate: start.Format(time.RFC3339),
		EndDate:   start.AddDate(0, 0, 1).Add(-time.Second).Format(time.RFC3339),
	})
	if err != nil {
		return nil, err
	}
	events := r.GetEvents()
	sort.SliceStable(events, func(i, j int) bool {
		return events[i].GetAttributes().GetStartDate().AsTime().Before(events[j].GetAttributes().GetStartDate().AsTime())
	})
	return events, nil
}

// Sync posts the events of the day that have no Slack message yet: those
// created from the web interface or the API, and the posts that failed.
func (b *Bot) Sync(parent context.Context) {
	ctx, cancel := context.WithTimeout(parent, taskTimeout)
	defer cancel()
	events, err := b.today(ctx)
	if err != nil {
		slog.Error("slack: cannot list the events to post", "error", err)
		return
	}
	for _, e := range events {
		if e.GetMetadata().GetSlackId() != "" {
			continue
		}
		if _, err := b.post(ctx, e); err != nil {
			slog.Error("slack: event not posted", "error", err)
		}
	}
}

func (b *Bot) postDigest(parent context.Context) {
	ctx, cancel := context.WithTimeout(parent, taskTimeout)
	defer cancel()
	// Never released: replicas fire within seconds of each other.
	if ok, err := b.leases.Acquire(ctx, "slack:digest", leaseTime); err != nil || !ok {
		if err != nil {
			slog.Error("slack: cannot take the digest lease", "error", err)
		}
		return
	}
	events, err := b.today(ctx)
	if err == nil {
		_, _, err = b.api.PostMessageContext(ctx, b.cfg.Channels[eventv1.Type_deployment], slack.MsgOptionText(b.digest(events), false), slack.MsgOptionDisableLinkUnfurl())
	}
	if err != nil {
		slog.Error("slack: daily digest not posted", "error", err)
	}
}

// projects lists the projects of the catalog whose name contains query.
func (b *Bot) projects(ctx context.Context, query string) ([]string, error) {
	r, err := b.catalogs.ListCatalogs(b.call(ctx, catalogv1.CatalogService_ListCatalogs_FullMethodName, ""), &catalogv1.ListCatalogsRequest{})
	if err != nil {
		return nil, err
	}
	var names []string
	for _, c := range r.GetCatalogs() {
		// Slack refuses an option longer than 75 characters.
		if c.GetType() == catalogv1.Type_project && len(c.GetName()) <= 75 && strings.Contains(strings.ToLower(c.GetName()), strings.ToLower(query)) {
			names = append(names, c.GetName())
		}
	}
	sort.Strings(names)
	return names, nil
}
