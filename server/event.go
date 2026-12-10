package server

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strconv"
	"time"

	v1alpha1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	lock "github.com/bananaops/tracker/generated/proto/lock/v1alpha1"
	"github.com/bananaops/tracker/internal/auth"
	"github.com/bananaops/tracker/internal/auth/authz"
	"github.com/bananaops/tracker/internal/config"
	store "github.com/bananaops/tracker/internal/stores"
	"github.com/bananaops/tracker/internal/utils"
	"github.com/prometheus/client_golang/prometheus"
	"go.mongodb.org/mongo-driver/mongo"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/durationpb"
	"google.golang.org/protobuf/types/known/timestamppb"
)

var (
	eventCounter = prometheus.NewCounterVec(
		prometheus.CounterOpts{
			Name: "tracker_event_status_total",
			Help: "Total number of events by status",
		},
		[]string{"service", "status", "environment"},
	)

	eventDuration = prometheus.NewHistogramVec(
		prometheus.HistogramOpts{
			Name: "tracker_event_duration_seconds",
			Help: "Duration of events in seconds",
			// From 10 seconds to a day: deployments and operations take minutes.
			Buckets: []float64{10, 30, 60, 120, 300, 600, 1200, 1800, 3600, 7200, 14400, 28800, 86400},
		},
		[]string{"service", "status", "environment"},
	)
)

type Event struct {
	v1alpha1.UnimplementedEventServiceServer
	store       *store.EventStoreClient
	lockService *Lock
	freezes     *store.FreezeStore
	logger      *slog.Logger
	// OnUpdate, when set, is told about each saved update: who made it, and the
	// integration it came through ("slack", "gitlab"), if any. It must not block.
	OnUpdate func(before, after *v1alpha1.Event, user, integration string)
}

func NewEvent() *Event {
	return &Event{
		UnimplementedEventServiceServer: v1alpha1.UnimplementedEventServiceServer{},
		store:                           store.NewStoreEvent(config.ConfigDatabase.EventCollection),
		lockService:                     NewLock(),
		freezes:                         store.NewFreezeStore(),
		logger:                          slog.Default(),
	}
}

// addChangelogEntry adds a new entry to the event's changelog
func addChangelogEntry(event *v1alpha1.Event, changeType v1alpha1.ChangeType, user, field, oldValue, newValue, comment string) {
	if event.Changelog == nil {
		event.Changelog = []*v1alpha1.ChangelogEntry{}
	}

	entry := &v1alpha1.ChangelogEntry{
		Timestamp:  timestamppb.Now(),
		User:       user,
		ChangeType: changeType,
		Field:      field,
		OldValue:   oldValue,
		NewValue:   newValue,
		Comment:    comment,
	}

	event.Changelog = append(event.Changelog, entry)
}

// author names who signs a changelog entry: the person an integration acts
// for, or the authenticated caller (a username, or apikey:<prefix>). Only an
// anonymous caller is taken at its word.
func author(ctx context.Context, claimed string) string {
	if actor := auth.ActorFromContext(ctx); actor != "" {
		return actor
	}
	if p, ok := auth.FromContext(ctx); ok && p.IsAuthenticated() && p.Username != "" {
		return p.Username
	}
	return cmp.Or(claimed, "system")
}

// lockHolder names who holds the lock of a running event: whom to ask, so its
// owner rather than the API key of a pipeline.
func lockHolder(ctx context.Context, owner string) string {
	return cmp.Or(auth.ActorFromContext(ctx), owner, author(ctx, ""))
}

const (
	changelogDefaultPerPage = 50
	changelogMaxPerPage     = 1000
	listEventsMaxPerPage    = 1000
	searchEventsMaxPerPage  = 10000
)

// shouldCreateLock détermine si un lock doit être créé pour cet événement
func shouldCreateLock(eventType v1alpha1.Type, status v1alpha1.Status) bool {
	// Créer un lock pour les déploiements et opérations qui démarrent
	return (eventType == v1alpha1.Type_deployment || eventType == v1alpha1.Type_operation) &&
		(status == v1alpha1.Status_start || status == v1alpha1.Status_in_progress)
}

// shouldReleaseLock détermine si le passage de before à after libère le lock
func shouldReleaseLock(before, after *v1alpha1.EventAttributes) bool {
	if after.GetType() != v1alpha1.Type_deployment && after.GetType() != v1alpha1.Type_operation {
		return false
	}
	switch after.GetStatus() {
	case v1alpha1.Status_success, v1alpha1.Status_failure, v1alpha1.Status_done, v1alpha1.Status_close, v1alpha1.Status_error:
		return true
	case v1alpha1.Status_planned, v1alpha1.Status_waiting_approval:
		// Un événement en cours qui est replanifié. Un lock posé à la main sur un
		// événement qui n'a pas commencé est conservé.
		return shouldCreateLock(before.GetType(), before.GetStatus())
	}
	return false
}

// getResourceType retourne le type de ressource pour le lock
func getResourceType(eventType v1alpha1.Type) string {
	switch eventType {
	case v1alpha1.Type_deployment:
		return "deployment"
	case v1alpha1.Type_operation:
		return "operation"
	default:
		return "unknown"
	}
}

// refused prefixes the message of err with what could not be done, and keeps
// its gRPC code.
func refused(err error, what string) error {
	s := status.Convert(err)
	return status.Errorf(s.Code(), "%s: %s", what, s.Message())
}

func (e *Event) CreateEvent(
	ctx context.Context,
	i *v1alpha1.CreateEventRequest,
) (*v1alpha1.CreateEventResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}
	ctx, cancel := writeContext(ctx)
	defer cancel()

	if i.GetAttributes() == nil {
		return nil, status.Error(codes.InvalidArgument, "attributes are required")
	}

	if err := authz.RequireService(ctx, i.GetAttributes().GetService()); err != nil {
		return nil, err
	}

	var event = &v1alpha1.Event{
		Title: i.Title,
		Attributes: &v1alpha1.EventAttributes{
			Message:       i.Attributes.Message,
			Source:        i.Attributes.Source,
			Type:          i.Attributes.Type,
			Priority:      i.Attributes.Priority,
			Impact:        i.Attributes.Impact,
			Environment:   i.Attributes.Environment,
			Owner:         i.Attributes.Owner,
			RelatedId:     i.Attributes.RelatedId,
			Service:       i.Attributes.Service,
			Status:        i.Attributes.Status,
			StartDate:     i.Attributes.StartDate,
			EndDate:       i.Attributes.EndDate,
			StakeHolders:  i.Attributes.StakeHolders,
			Notification:  i.Attributes.Notification,
			Notifications: i.Attributes.Notifications,
		},
		Links: &v1alpha1.EventLinks{
			PullRequestLink: i.GetLinks().GetPullRequestLink(),
			Ticket:          i.GetLinks().GetTicket(),
		},
		Metadata: &v1alpha1.EventMetadata{
			SlackId: i.SlackId,
		},
	}

	if event.Attributes.RelatedId != "" {
		// check attributes.relatedId is present
		relatedEvent, err := e.store.Get(ctx, map[string]interface{}{"metadata.id": &i.Attributes.RelatedId})
		// An event outside the caller's scope is reported as missing, with
		// the same message, so that its existence does not leak.
		if errors.Is(err, mongo.ErrNoDocuments) || (err == nil && !authz.ScopeFromContext(ctx).Allows(relatedEvent.GetAttributes().GetService())) {
			return nil, status.Errorf(codes.InvalidArgument, "no event found in tracker for attributes.related_id %s", i.Attributes.RelatedId)
		}
		if err != nil {
			return nil, err
		}

		event.Metadata.Duration = durationpb.New(time.Since(relatedEvent.Metadata.CreatedAt.AsTime()))

	}

	eventCounter.With(prometheus.Labels{"status": i.Attributes.Status.String(), "service": i.Attributes.Service, "environment": i.Attributes.Environment.String()}).Inc()

	// Add initial changelog entry
	user := author(ctx, i.Attributes.Owner)
	addChangelogEntry(event, v1alpha1.ChangeType_created, user, "", "", "", "Event created")

	// Vérifier et créer un lock si nécessaire AVANT de créer l'événement. It is
	// authorized by event:write, not lock:write: creating an event that locks a
	// service is one operation from the caller's point of view.
	var eventLock *lock.Lock
	if shouldCreateLock(i.Attributes.Type, i.Attributes.Status) {
		frozen, err := e.checkFreeze(ctx, i.Attributes, i.GetFreezeJustification())
		if err != nil {
			return nil, refused(err, "cannot create event")
		}
		if frozen != "" {
			addChangelogEntry(event, v1alpha1.ChangeType_commented, user, "", "", "", frozen)
		}
		// The event has no id yet, the lock gets it below.
		eventLock, err = e.lockService.lockForEvent(ctx, i.Attributes, lockHolder(ctx, i.Attributes.Owner), "")
		if comment := observedConflict(ctx, err); comment != "" {
			addChangelogEntry(event, v1alpha1.ChangeType_commented, user, "", "", "", comment)
		} else if err != nil {
			return nil, refused(err, "cannot create event")
		}
	}

	var eventResult = &v1alpha1.CreateEventResponse{}
	var err error
	eventResult.Event, err = e.store.Create(ctx, event)
	if err != nil {
		// Do not leave the service locked by an event that does not exist.
		e.lockService.undoLock(ctx, eventLock)
		return nil, err
	}

	// Mettre à jour le lock avec l'event_id
	if eventLock != nil {
		eventLock.EventId = eventResult.Event.Metadata.Id
		if _, errUpd := e.lockService.store.Update(ctx, map[string]interface{}{"id": eventLock.Id}, eventLock); errUpd != nil {
			e.logger.Warn("failed to update lock with event_id", "lock_id", eventLock.Id, "event_id", eventLock.EventId, "error", errUpd)
		}
	}

	// log event to json format
	e.logger.Info("event created",
		"title", eventResult.Event.Title,
		"message", eventResult.Event.Attributes.Message,
		"priority", eventResult.Event.Attributes.Priority.String(),
		"environment", eventResult.Event.Attributes.Environment.String(),
		"owner", eventResult.Event.Attributes.Owner,
		"impact", eventResult.Event.Attributes.Impact,
		"service", eventResult.Event.Attributes.Service,
		"status", eventResult.Event.Attributes.Status.String(),
		"type", eventResult.Event.Attributes.Type.String(),
		"pull_request", eventResult.Event.Links.PullRequestLink,
		"id", eventResult.Event.Metadata.Id,
		"created_at", eventResult.Event.Metadata.CreatedAt.AsTime(),
	)

	return eventResult, nil
}

func (e *Event) GetEvent(
	ctx context.Context,
	i *v1alpha1.GetEventRequest,
) (*v1alpha1.GetEventResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}

	var eventResult = &v1alpha1.GetEventResponse{}
	var err error

	if utils.IsUUID(i.Id) {
		eventResult.Event, err = e.store.Get(ctx, map[string]interface{}{"metadata.id": i.Id})
		if err != nil {
			return nil, lookupError(err, "no event found in tracker for id %s", i.Id)
		}
	} else {
		eventResult.Event, err = e.store.Get(ctx, map[string]interface{}{"metadata.slackid": i.Id})
		if err != nil {
			return nil, lookupError(err, "no event found in tracker for slack id %s", i.Id)
		}
	}

	if err := authz.RequireService(ctx, eventResult.Event.GetAttributes().GetService()); err != nil {
		return nil, err
	}

	return eventResult, nil
}

func (e *Event) SearchEvents(
	ctx context.Context,
	i *v1alpha1.SearchEventsRequest,
) (*v1alpha1.SearchEventsResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}

	filter, err := utils.CreateFilter(i)
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, err.Error())
	}

	var eventsResult = &v1alpha1.SearchEventsResponse{}
	perPage, page := pageBounds(i.GetPerPage().GetValue(), i.GetPage().GetValue(), searchEventsMaxPerPage)
	var total int64
	eventsResult.Events, total, err = e.store.SearchPage(ctx, authz.ScopeFromContext(ctx), filter, perPage, page)
	if err != nil {
		return nil, err
	}
	keepApprovalsOnly(eventsResult.Events)
	eventsResult.TotalCount = uint32(total) // #nosec G115 -- a collection never holds 2^32 events

	return eventsResult, nil
}

func (e *Event) ListEvents(
	ctx context.Context,
	i *v1alpha1.ListEventsRequest,
) (*v1alpha1.ListEventsResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}

	var eventsResult = &v1alpha1.ListEventsResponse{}
	var err error

	perPage, page := pageBounds(i.GetPerPage().GetValue(), i.GetPage().GetValue(), listEventsMaxPerPage)
	var total int64
	eventsResult.Events, total, err = e.store.ListPage(ctx, authz.ScopeFromContext(ctx), perPage, page)
	if err != nil {
		return nil, err
	}
	keepApprovalsOnly(eventsResult.Events)
	eventsResult.TotalCount = uint32(total) // #nosec G115 -- a collection never holds 2^32 events
	return eventsResult, nil
}

// pageBounds returns the page size and number asked for. The size is limit by
// default and at most: an unbounded answer would exhaust the memory.
func pageBounds(perPage uint32, page int32, limit int64) (int64, int64) {
	size := int64(perPage)
	if size == 0 || size > limit {
		size = limit
	}
	return size, max(int64(page), 1)
}

func (e *Event) TodayEvents(
	ctx context.Context,
	i *v1alpha1.TodayEventsRequest,
) (*v1alpha1.TodayEventsResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}

	start, end := todayRange(time.Now())
	var todayFilter = &v1alpha1.SearchEventsRequest{StartDate: start, EndDate: end}

	filter, err := utils.CreateFilter(todayFilter)
	if err != nil {
		return nil, err
	}

	var eventsResult = &v1alpha1.TodayEventsResponse{}
	eventsResult.Events, err = e.store.Search(ctx, authz.ScopeFromContext(ctx), filter)
	if err != nil {
		return nil, err
	}
	keepApprovalsOnly(eventsResult.Events)
	eventsResult.TotalCount = uint32(len(eventsResult.Events))

	return eventsResult, nil
}

// keepApprovalsOnly trims the changelog of events returned in bulk (list,
// search, today) to its approval entries: lists only show whether an event
// is approved, and the whole history was half of their payload. GetEvent and
// GetEventChangelog still return it in full.
func keepApprovalsOnly(events []*v1alpha1.Event) {
	for _, ev := range events {
		approvals := ev.Changelog[:0:0]
		for _, entry := range ev.Changelog {
			if entry.GetChangeType() == v1alpha1.ChangeType_approved {
				approvals = append(approvals, entry)
			}
		}
		ev.Changelog = approvals
	}
}

// todayRange returns the bounds of the day of now, in the time zone of now
// (the server's, TZ), as RFC 3339 timestamps. Writing the local date with a
// Z suffix would shift the day by the offset of the server.
func todayRange(now time.Time) (start, end string) {
	midnight := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	return midnight.Format(time.RFC3339), midnight.AddDate(0, 0, 1).Add(-time.Second).Format(time.RFC3339)
}

func (e *Event) UpdateEvent(
	ctx context.Context,
	i *v1alpha1.UpdateEventRequest,
) (*v1alpha1.UpdateEventResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}
	ctx, cancel := writeContext(ctx)
	defer cancel()

	if i.GetAttributes() == nil {
		return nil, status.Error(codes.InvalidArgument, "attributes are required")
	}

	var eventResult = &v1alpha1.UpdateEventResponse{}
	var eventDatabase = &v1alpha1.GetEventResponse{}
	var err error

	if i.SlackId == "" {
		eventDatabase.Event, err = e.store.Get(ctx, map[string]interface{}{"metadata.id": i.Id})
		if err != nil {
			return nil, lookupError(err, "no event found in tracker for id %s", i.Id)
		}
	} else {
		eventDatabase.Event, err = e.store.Get(ctx, map[string]interface{}{"metadata.slackid": i.SlackId})
		if err != nil {
			return nil, lookupError(err, "no event found in tracker for slack id %s", i.SlackId)
		}
	}

	// Both the stored and the new service must be in scope, so an event
	// cannot be moved into or out of the caller's scope.
	if err := authz.RequireService(ctx, eventDatabase.Event.GetAttributes().GetService(), i.GetAttributes().GetService()); err != nil {
		return nil, err
	}

	var event = &v1alpha1.Event{
		Title: i.Title,
		Attributes: &v1alpha1.EventAttributes{
			Message:       i.Attributes.Message,
			Source:        i.Attributes.Source,
			Type:          i.Attributes.Type,
			Priority:      i.Attributes.Priority,
			Impact:        i.Attributes.Impact,
			Environment:   i.Attributes.Environment,
			Owner:         i.Attributes.Owner,
			RelatedId:     i.Attributes.RelatedId,
			Service:       i.Attributes.Service,
			Status:        i.Attributes.Status,
			StartDate:     i.Attributes.StartDate,
			EndDate:       i.Attributes.EndDate,
			StakeHolders:  i.Attributes.StakeHolders,
			Notification:  i.Attributes.Notification,
			Notifications: i.Attributes.Notifications,
		},
		Links: &v1alpha1.EventLinks{
			PullRequestLink: i.GetLinks().GetPullRequestLink(),
			Ticket:          i.GetLinks().GetTicket(),
		},
		Metadata: &v1alpha1.EventMetadata{
			// An update by id carries no Slack id: keep the stored one.
			SlackId:   cmp.Or(i.SlackId, eventDatabase.Event.GetMetadata().GetSlackId()),
			CreatedAt: eventDatabase.Event.Metadata.CreatedAt,
			Duration:  eventDatabase.Event.Metadata.Duration,
			Id:        eventDatabase.Event.Metadata.Id,
		},
	}

	user := author(ctx, i.Attributes.Owner)

	// An event that starts, or that moves while running, needs its service to
	// be free.
	before := eventDatabase.Event.GetAttributes()
	moved := before.GetService() != event.Attributes.Service || before.GetEnvironment() != event.Attributes.Environment
	running := shouldCreateLock(event.Attributes.Type, event.Attributes.Status)
	var eventLock *lock.Lock
	var conflict, frozen string
	if running && (moved || !shouldCreateLock(before.GetType(), before.GetStatus())) {
		what := fmt.Sprintf("cannot set the event to %s", event.Attributes.Status)
		if frozen, err = e.checkFreeze(ctx, event.Attributes, i.GetFreezeJustification()); err != nil {
			return nil, refused(err, what)
		}
		eventLock, err = e.lockService.lockForEvent(ctx, event.Attributes, lockHolder(ctx, i.Attributes.Owner), event.Metadata.Id)
		if conflict = observedConflict(ctx, err); conflict == "" && err != nil {
			return nil, refused(err, what)
		}
	}

	// The duration is measured when the event reaches failure or success; a
	// later update of a finished event keeps it.
	finished := event.Attributes.Status == v1alpha1.Status_failure || event.Attributes.Status == v1alpha1.Status_success
	if finished && eventDatabase.Event.Attributes.Status != event.Attributes.Status {
		now := time.Now()
		duration := now.Sub(startedAt(eventDatabase.Event, now))
		event.Metadata.Duration = durationpb.New(duration)
		recordEvent(event.Attributes.Status.String(), event.Attributes.Service, event.Attributes.Environment.String(), duration)
	}

	// Preserve existing changelog
	event.Changelog = eventDatabase.Event.Changelog

	// Check for status change
	if eventDatabase.Event.Attributes.Status != event.Attributes.Status {
		addChangelogEntry(
			event,
			v1alpha1.ChangeType_status_changed,
			user,
			"status",
			eventDatabase.Event.Attributes.Status.String(),
			event.Attributes.Status.String(),
			"Status updated",
		)
	}

	// Check for ticket link change
	if eventDatabase.Event.GetLinks().GetTicket() != event.Links.Ticket && event.Links.Ticket != "" {
		addChangelogEntry(
			event,
			v1alpha1.ChangeType_linked,
			user,
			"ticket",
			eventDatabase.Event.GetLinks().GetTicket(),
			event.Links.Ticket,
			"Jira ticket linked",
		)
	}

	// Check for priority change
	if eventDatabase.Event.Attributes.Priority != event.Attributes.Priority {
		addChangelogEntry(
			event,
			v1alpha1.ChangeType_updated,
			user,
			"priority",
			eventDatabase.Event.Attributes.Priority.String(),
			event.Attributes.Priority.String(),
			"Priority updated",
		)
	}

	// Check for title change
	if eventDatabase.Event.Title != event.Title {
		addChangelogEntry(
			event,
			v1alpha1.ChangeType_updated,
			user,
			"title",
			eventDatabase.Event.Title,
			event.Title,
			"Title updated",
		)
	}

	// The other fields that change what the event is about. An owner change
	// is not an approval: AddChangelogEntry records those.
	for _, f := range []struct{ field, old, new, comment string }{
		{"owner", before.GetOwner(), event.Attributes.Owner, "Owner updated"},
		{"service", before.GetService(), event.Attributes.Service, "Service changed"},
		{"environment", before.GetEnvironment().String(), event.Attributes.Environment.String(), "Environment changed"},
		{"type", before.GetType().String(), event.Attributes.Type.String(), "Type changed"},
		{"impact", strconv.FormatBool(before.GetImpact()), strconv.FormatBool(event.Attributes.Impact), "Impact updated"},
	} {
		if f.old != f.new {
			addChangelogEntry(event, v1alpha1.ChangeType_updated, user, f.field, f.old, f.new, f.comment)
		}
	}

	// Add general update entry if no specific changes were tracked
	if len(event.Changelog) == len(eventDatabase.Event.Changelog) {
		addChangelogEntry(event, v1alpha1.ChangeType_updated, user, "", "", "", "Event updated")
	}

	if frozen != "" {
		addChangelogEntry(event, v1alpha1.ChangeType_commented, user, "", "", "", frozen)
	}
	if conflict != "" {
		addChangelogEntry(event, v1alpha1.ChangeType_commented, user, "", "", "", conflict)
	}
	if eventLock != nil {
		addChangelogEntry(event, v1alpha1.ChangeType_locked, user, "", "", "", fmt.Sprintf("Service locked in %s", eventLock.Environment))
	}

	// Use the appropriate filter based on whether SlackId or Id is provided
	var filter map[string]interface{}
	if i.SlackId != "" {
		filter = map[string]interface{}{"metadata.slackid": i.SlackId}
	} else {
		filter = map[string]interface{}{"metadata.id": i.Id}
	}

	eventResult.Event, err = e.store.Update(ctx, filter, event)
	if err != nil {
		e.lockService.undoLock(ctx, eventLock)
		return nil, err
	}

	// Libérer le lock si l'événement se termine, ou l'ancien s'il a été déplacé
	if shouldReleaseLock(before, event.Attributes) || (moved && eventLock != nil) {
		err = e.lockService.UnlockByEventId(ctx, eventResult.Event.Metadata.Id, eventLock.GetId())
		if err != nil {
			e.logger.Warn("failed to release lock",
				"event_id", eventResult.Event.Metadata.Id,
				"service", event.Attributes.Service,
				"error", err,
			)
			// Ne pas retourner d'erreur, l'événement est déjà mis à jour
		} else {
			e.logger.Info("lock released for event",
				"event_id", eventResult.Event.Metadata.Id,
				"service", event.Attributes.Service,
				"status", event.Attributes.Status.String(),
			)
		}
	}

	if e.OnUpdate != nil {
		var integration string
		if p, ok := auth.FromContext(ctx); ok && p.Kind == auth.KindIntegration {
			integration = p.Username
		}
		e.OnUpdate(eventDatabase.Event, eventResult.Event, user, integration)
	}

	return eventResult, nil
}

// DeleteEvents implements the EventService.DeleteEvents RPC. The method is
// named DeleteEvents (plural) to match the generated EventServiceServer
// interface; the previous DeleteEvent (singular) name never satisfied that
// interface, so the RPC always fell back to the embedded unimplemented stub.
func (e *Event) DeleteEvents(
	ctx context.Context,
	i *v1alpha1.DeleteEventRequest,
) (*v1alpha1.DeleteEventResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}
	ctx, cancel := writeContext(ctx)
	defer cancel()

	// A restricted caller may only delete an event of its scope. An unknown
	// id keeps today's answer: nothing is deleted and no error is returned.
	if scope := authz.ScopeFromContext(ctx); !scope.All {
		existing, err := e.store.Get(ctx, map[string]interface{}{"metadata.id": i.Id})
		switch {
		case err == nil:
			if err := authz.RequireService(ctx, existing.GetAttributes().GetService()); err != nil {
				return nil, err
			}
		case errors.Is(err, mongo.ErrNoDocuments):
		default:
			return nil, fmt.Errorf("lookup event %s: %w", i.Id, err)
		}
	}

	var eventResult = &v1alpha1.DeleteEventResponse{}

	err := e.store.Delete(ctx, map[string]interface{}{"metadata.id": i.Id})
	if err != nil {
		return nil, err
	}

	// A deleted event must not keep its service locked
	if err := e.lockService.UnlockByEventId(ctx, i.Id, ""); err != nil {
		e.logger.Warn("failed to release the lock of a deleted event", "event_id", i.Id, "error", err)
	}

	return eventResult, nil
}

func (e *Event) AddChangelogEntry(
	ctx context.Context,
	i *v1alpha1.AddChangelogEntryRequest,
) (*v1alpha1.AddChangelogEntryResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}
	ctx, cancel := writeContext(ctx)
	defer cancel()

	// Retrieve the existing event
	eventDatabase, err := e.store.Get(ctx, map[string]interface{}{"metadata.id": i.Id})
	if err != nil {
		return nil, lookupError(err, "no event found in tracker for id %s", i.Id)
	}
	if err := authz.RequireService(ctx, eventDatabase.GetAttributes().GetService()); err != nil {
		return nil, err
	}

	// Validate the changelog entry
	if i.Entry == nil {
		return nil, status.Error(codes.InvalidArgument, "entry is required")
	}

	// The server signs and dates the entry, whatever the client sent
	i.Entry.User = author(ctx, i.Entry.User)
	i.Entry.Timestamp = timestamppb.Now()

	// Append the new changelog entry
	if eventDatabase.Changelog == nil {
		eventDatabase.Changelog = []*v1alpha1.ChangelogEntry{}
	}
	eventDatabase.Changelog = append(eventDatabase.Changelog, i.Entry)

	// Update the event in the database
	updatedEvent, err := e.store.Update(ctx, map[string]interface{}{"metadata.id": i.Id}, eventDatabase)
	if err != nil {
		return nil, fmt.Errorf("failed to update event changelog: %w", err)
	}

	e.logger.Info("changelog entry added",
		"event_id", i.Id,
		"user", i.Entry.User,
		"change_type", i.Entry.ChangeType.String(),
	)

	return &v1alpha1.AddChangelogEntryResponse{
		Event: updatedEvent,
	}, nil
}

func (e *Event) GetEventChangelog(
	ctx context.Context,
	i *v1alpha1.GetEventChangelogRequest,
) (*v1alpha1.GetEventChangelogResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}

	// Retrieve the existing event
	eventDatabase, err := e.store.Get(ctx, map[string]interface{}{"metadata.id": i.Id})
	if err != nil {
		return nil, lookupError(err, "no event found in tracker for id %s", i.Id)
	}
	if err := authz.RequireService(ctx, eventDatabase.GetAttributes().GetService()); err != nil {
		return nil, err
	}

	// Get pagination parameters with defaults. The arithmetic is done on int
	// with per_page capped, so no request value can overflow it.
	perPage := changelogDefaultPerPage
	if v := i.GetPerPage().GetValue(); v > 0 {
		perPage = int(min(v, changelogMaxPerPage))
	}

	page := 1
	if v := i.GetPage().GetValue(); v > 1 {
		page = int(v)
	}

	// Calculate pagination
	totalCount := uint32(len(eventDatabase.Changelog)) // #nosec G115 -- a changelog never holds 2^32 entries
	startIdx := (page - 1) * perPage
	if startIdx >= len(eventDatabase.Changelog) {
		return &v1alpha1.GetEventChangelogResponse{
			Changelog:  []*v1alpha1.ChangelogEntry{},
			TotalCount: totalCount,
		}, nil
	}
	endIdx := min(startIdx+perPage, len(eventDatabase.Changelog))

	// Extract the paginated changelog
	paginatedChangelog := eventDatabase.Changelog[startIdx:endIdx]

	e.logger.Info("changelog retrieved",
		"event_id", i.Id,
		"total_entries", totalCount,
		"page", page,
		"per_page", perPage,
	)

	return &v1alpha1.GetEventChangelogResponse{
		Changelog:  paginatedChangelog,
		TotalCount: totalCount,
	}, nil
}

func (e *Event) AddSlackId(
	ctx context.Context,
	i *v1alpha1.AddSlackIdRequest,
) (*v1alpha1.AddSlackIdResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}
	ctx, cancel := writeContext(ctx)
	defer cancel()

	// Retrieve the existing event
	eventDatabase, err := e.store.Get(ctx, map[string]interface{}{"metadata.id": i.Id})
	if err != nil {
		return nil, lookupError(err, "no event found in tracker for id %s", i.Id)
	}
	if err := authz.RequireService(ctx, eventDatabase.GetAttributes().GetService()); err != nil {
		return nil, err
	}

	// Validate the Slack ID
	if i.SlackId == "" {
		return nil, status.Error(codes.InvalidArgument, "slack_id is required")
	}

	// Check if Slack ID already exists
	if eventDatabase.Metadata.SlackId != "" {
		return nil, status.Errorf(codes.AlreadyExists, "event already has a slack_id: %s", eventDatabase.Metadata.SlackId)
	}

	// Update the Slack ID
	eventDatabase.Metadata.SlackId = i.SlackId

	// Add changelog entry
	user := author(ctx, eventDatabase.Attributes.Owner)
	addChangelogEntry(
		eventDatabase,
		v1alpha1.ChangeType_linked,
		user,
		"slack_id",
		"",
		i.SlackId,
		"Slack message linked",
	)

	// Update the event in the database
	updatedEvent, err := e.store.Update(ctx, map[string]interface{}{"metadata.id": i.Id}, eventDatabase)
	if err != nil {
		return nil, fmt.Errorf("failed to update event with slack_id: %w", err)
	}

	e.logger.Info("slack_id added to event",
		"event_id", i.Id,
		"slack_id", i.SlackId,
	)

	return &v1alpha1.AddSlackIdResponse{
		Event: updatedEvent,
	}, nil
}

// startedAt tells when the work of an event began: when it was last set
// running, or its start date, or its creation. A deployment planned on Monday
// and run on Thursday did not last three days.
func startedAt(event *v1alpha1.Event, now time.Time) time.Time {
	for i := len(event.GetChangelog()) - 1; i >= 0; i-- {
		entry := event.GetChangelog()[i]
		if entry.GetChangeType() == v1alpha1.ChangeType_status_changed &&
			(entry.GetNewValue() == v1alpha1.Status_start.String() || entry.GetNewValue() == v1alpha1.Status_in_progress.String()) {
			return entry.GetTimestamp().AsTime()
		}
	}
	if start := event.GetAttributes().GetStartDate(); start != nil && start.AsTime().Before(now) {
		return start.AsTime()
	}
	return event.GetMetadata().GetCreatedAt().AsTime()
}

func recordEvent(status string, service string, environment string, duration time.Duration) {
	// Incrase the counter of events
	eventCounter.With(prometheus.Labels{"status": status, "service": service, "environment": environment}).Inc()

	// save duration of events
	eventDuration.With(prometheus.Labels{"status": status, "service": service, "environment": environment}).Observe(duration.Seconds())
}

func (e *Event) GetEventStats(
	ctx context.Context,
	i *v1alpha1.GetEventStatsRequest,
) (*v1alpha1.GetEventStatsResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}

	// Build filter from request
	statsFilter := &utils.StatsFilter{
		StartDate: i.StartDate,
		EndDate:   i.EndDate,
		Source:    i.Source,
		Service:   i.Service,
	}

	// Convert environments
	if len(i.Environments) > 0 {
		statsFilter.Environments = make([]int32, len(i.Environments))
		for idx, env := range i.Environments {
			statsFilter.Environments[idx] = int32(env)
		}
	}

	// Convert impact
	if i.Impact != nil {
		impact := i.Impact.Value
		statsFilter.Impact = &impact
	}

	// Convert priorities
	if len(i.Priorities) > 0 {
		statsFilter.Priorities = make([]int32, len(i.Priorities))
		for idx, p := range i.Priorities {
			statsFilter.Priorities[idx] = int32(p)
		}
	}

	// Convert types
	if len(i.Types) > 0 {
		statsFilter.Types = make([]int32, len(i.Types))
		for idx, t := range i.Types {
			statsFilter.Types[idx] = int32(t)
		}
	}

	// Convert statuses
	if len(i.Statuses) > 0 {
		statsFilter.Statuses = make([]int32, len(i.Statuses))
		for idx, s := range i.Statuses {
			statsFilter.Statuses[idx] = int32(s)
		}
	}

	filter, err := utils.CreateStatsFilter(statsFilter)
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, err.Error())
	}

	count, err := e.store.CountWithFilter(ctx, authz.ScopeFromContext(ctx), filter)
	if err != nil {
		return nil, fmt.Errorf("failed to count events: %w", err)
	}

	// Safe conversion: count is always >= 0
	var totalCount uint64
	if count >= 0 {
		totalCount = uint64(count) // #nosec G115
	}

	e.logger.Info("event stats retrieved",
		"start_date", i.StartDate,
		"end_date", i.EndDate,
		"count", totalCount,
	)

	return &v1alpha1.GetEventStatsResponse{
		TotalCount: totalCount,
		StartDate:  i.StartDate,
		EndDate:    i.EndDate,
	}, nil
}

func (e *Event) GetEventStatsByMonth(
	ctx context.Context,
	i *v1alpha1.GetEventStatsByMonthRequest,
) (*v1alpha1.GetEventStatsByMonthResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}

	// Build filter from request
	statsFilter := &utils.StatsFilter{
		StartDate: i.StartDate,
		EndDate:   i.EndDate,
		Source:    i.Source,
		Service:   i.Service,
	}

	// Convert environments
	if len(i.Environments) > 0 {
		statsFilter.Environments = make([]int32, len(i.Environments))
		for idx, env := range i.Environments {
			statsFilter.Environments[idx] = int32(env)
		}
	}

	// Convert impact
	if i.Impact != nil {
		impact := i.Impact.Value
		statsFilter.Impact = &impact
	}

	// Convert priorities
	if len(i.Priorities) > 0 {
		statsFilter.Priorities = make([]int32, len(i.Priorities))
		for idx, p := range i.Priorities {
			statsFilter.Priorities[idx] = int32(p)
		}
	}

	// Convert types
	if len(i.Types) > 0 {
		statsFilter.Types = make([]int32, len(i.Types))
		for idx, t := range i.Types {
			statsFilter.Types[idx] = int32(t)
		}
	}

	// Convert statuses
	if len(i.Statuses) > 0 {
		statsFilter.Statuses = make([]int32, len(i.Statuses))
		for idx, s := range i.Statuses {
			statsFilter.Statuses[idx] = int32(s)
		}
	}

	filter, err := utils.CreateStatsFilter(statsFilter)
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, err.Error())
	}

	results, err := e.store.AggregateByMonth(ctx, authz.ScopeFromContext(ctx), filter, i.GroupByService)
	if err != nil {
		return nil, fmt.Errorf("failed to aggregate events by month: %w", err)
	}

	// Convert results to proto
	stats := make([]*v1alpha1.MonthlyStats, len(results))
	var totalCount uint64
	for idx, r := range results {
		// Safe conversion: r.Count is always >= 0
		var count uint64
		if r.Count >= 0 {
			count = uint64(r.Count) // #nosec G115
		}
		stats[idx] = &v1alpha1.MonthlyStats{
			Year:    r.Year,
			Month:   r.Month,
			Count:   count,
			Service: r.Service,
		}
		totalCount += count
	}

	e.logger.Info("event stats by month retrieved",
		"start_date", i.StartDate,
		"end_date", i.EndDate,
		"months_count", len(stats),
		"total_count", totalCount,
		"group_by_service", i.GroupByService,
	)

	return &v1alpha1.GetEventStatsByMonthResponse{
		Stats:      stats,
		TotalCount: totalCount,
		StartDate:  i.StartDate,
		EndDate:    i.EndDate,
	}, nil
}

func init() {
	// Enregistrer les métriques
	prometheus.MustRegister(eventCounter)
	prometheus.MustRegister(eventDuration)
}
