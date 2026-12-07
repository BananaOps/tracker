package server

import (
	"context"
	"sync"
	"testing"

	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	lockv1 "github.com/bananaops/tracker/generated/proto/lock/v1alpha1"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

type lockEnv struct {
	*scopeServices
	t *testing.T
}

func newLockEnv(t *testing.T) lockEnv {
	return lockEnv{newScopeServices(t, scopeDB(t)), t}
}

func change(eventType eventv1.Type, st eventv1.Status) *eventv1.EventAttributes {
	a := incident("checkout")
	a.Type, a.Status, a.Owner = eventType, st, "alex"
	return a
}

func (x lockEnv) create(title string, a *eventv1.EventAttributes) *eventv1.Event {
	x.t.Helper()
	r, err := x.events.CreateEvent(eventCtx("CreateEvent"), &eventv1.CreateEventRequest{Title: title, Attributes: a})
	require.NoError(x.t, err)
	return r.Event
}

func (x lockEnv) update(e *eventv1.Event, edit func(*eventv1.EventAttributes)) error {
	edit(e.Attributes)
	_, err := x.events.UpdateEvent(eventCtx("UpdateEvent"), &eventv1.UpdateEventRequest{Id: e.Metadata.Id, Title: e.Title, Attributes: e.Attributes})
	return err
}

func (x lockEnv) set(e *eventv1.Event, st eventv1.Status) error {
	return x.update(e, func(a *eventv1.EventAttributes) { a.Status = st })
}

func (x lockEnv) locked(service string) []*lockv1.Lock {
	x.t.Helper()
	locks, err := x.lockStore.ListByService(context.Background(), service)
	require.NoError(x.t, err)
	return locks
}

func TestStartingALockedServiceIsRefused(t *testing.T) {
	x := newLockEnv(t)
	first := x.create("Release 2.4", change(eventv1.Type_deployment, eventv1.Status_planned))
	second := x.create("Restart", change(eventv1.Type_operation, eventv1.Status_planned))
	require.Empty(t, x.locked("checkout"))

	require.NoError(t, x.set(first, eventv1.Status_in_progress))
	locks := x.locked("checkout")
	require.Len(t, locks, 1)
	assert.Equal(t, first.Metadata.Id, locks[0].EventId)

	// Another resource of the same service is refused too.
	err := x.set(second, eventv1.Status_in_progress)
	require.Equal(t, codes.AlreadyExists, status.Code(err))
	assert.Equal(t, `cannot set the event to in_progress: service checkout is already locked in production by the event "Release 2.4" (alex)`, status.Convert(err).Message())
	stored, err := x.eventStore.Get(context.Background(), map[string]interface{}{"metadata.id": second.Metadata.Id})
	require.NoError(t, err)
	assert.Equal(t, eventv1.Status_planned, stored.Attributes.Status, "a refused event is left as it was")
	assert.Len(t, stored.Changelog, 1)

	_, err = x.events.CreateEvent(eventCtx("CreateEvent"), &eventv1.CreateEventRequest{Title: "Hotfix", Attributes: change(eventv1.Type_deployment, eventv1.Status_start)})
	assert.ErrorContains(t, err, `cannot create event: service checkout is already locked in production by the event "Release 2.4"`)

	// Another environment is free, and so is the service once the event is done.
	uat := change(eventv1.Type_deployment, eventv1.Status_start)
	uat.Environment = eventv1.Environment_UAT
	x.create("UAT", uat)
	require.NoError(t, x.set(first, eventv1.Status_success))
	require.NoError(t, x.set(second, eventv1.Status_in_progress))
}

func TestManualLocks(t *testing.T) {
	x := newLockEnv(t)
	e := x.create("Release", func() *eventv1.EventAttributes {
		a := change(eventv1.Type_deployment, eventv1.Status_planned)
		a.Environment = eventv1.Environment_UAT
		return a
	}())
	lock := func(eventID string) string {
		r, err := x.locks.CreateLock(lockCtx("CreateLock"), &lockv1.CreateLockRequest{Service: "checkout", Environment: "uat", Resource: "maintenance", Who: "sam", EventId: eventID})
		require.NoError(t, err)
		return r.Lock.Id
	}
	id := lock("")
	assert.ErrorContains(t, x.set(e, eventv1.Status_in_progress), "service checkout is already locked in uat by sam (maintenance lock)")
	_, err := x.locks.UnLock(lockCtx("UnLock"), &lockv1.UnLockRequest{Id: id})
	require.NoError(t, err)

	// The event may start under its own lock, which editing it before keeps.
	lock(e.Metadata.Id)
	require.NoError(t, x.set(e, eventv1.Status_planned))
	require.Len(t, x.locked("checkout"), 1)
	require.NoError(t, x.set(e, eventv1.Status_in_progress))
	require.Len(t, x.locked("checkout"), 1)
}

func TestLockFollowsTheEvent(t *testing.T) {
	x := newLockEnv(t)
	for _, st := range []eventv1.Status{eventv1.Status_success, eventv1.Status_failure, eventv1.Status_done, eventv1.Status_close, eventv1.Status_error, eventv1.Status_planned} {
		e := x.create("Release", change(eventv1.Type_deployment, eventv1.Status_start))
		require.NoError(t, x.set(e, eventv1.Status_warning))
		require.Len(t, x.locked("checkout"), 1)
		require.NoError(t, x.set(e, eventv1.Status_in_progress), "the event already holds the lock")
		require.NoError(t, x.set(e, st))
		require.Empty(t, x.locked("checkout"), st.String())
	}

	e := x.create("Release", change(eventv1.Type_deployment, eventv1.Status_start))
	require.NoError(t, x.update(e, func(a *eventv1.EventAttributes) { a.Service = "billing" }))
	require.Empty(t, x.locked("checkout"))
	require.Len(t, x.locked("billing"), 1)

	_, err := x.events.DeleteEvents(eventCtx("DeleteEvents"), &eventv1.DeleteEventRequest{Id: e.Metadata.Id})
	require.NoError(t, err)
	require.Empty(t, x.locked("billing"))
}

func TestConcurrentStartsNeverOverlap(t *testing.T) {
	x := newLockEnv(t)
	var events []*eventv1.Event
	for i := range 8 {
		events = append(events, x.create("Change", change([]eventv1.Type{eventv1.Type_deployment, eventv1.Type_operation}[i%2], eventv1.Status_planned)))
	}
	errs := make([]error, len(events))
	var wg sync.WaitGroup
	for i, e := range events {
		wg.Go(func() { errs[i] = x.set(e, eventv1.Status_in_progress) })
	}
	wg.Wait()
	started := 0
	for _, err := range errs {
		if err == nil {
			started++
		}
	}
	assert.LessOrEqual(t, started, 1)
	assert.Len(t, x.locked("checkout"), started)
}

func TestLockedMessageHidesAnEventOutsideTheScope(t *testing.T) {
	x := newLockEnv(t)
	secret := x.create("Secret project", func() *eventv1.EventAttributes { a := incident("hidden"); return a }())
	_, err := x.locks.CreateLock(lockCtx("CreateLock"), &lockv1.CreateLockRequest{Service: "checkout", Environment: "production", Who: "sam", EventId: secret.Metadata.Id})
	require.NoError(t, err)
	_, err = x.events.CreateEvent(scopeCtx(scopedPrincipal("checkout"), "/tracker.event.v1alpha1.EventService/CreateEvent"),
		&eventv1.CreateEventRequest{Title: "Release", Attributes: change(eventv1.Type_deployment, eventv1.Status_start)})
	require.ErrorContains(t, err, "already locked in production by sam")
	assert.NotContains(t, err.Error(), "Secret project")
}
