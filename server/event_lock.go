package server

import (
	"context"
	"fmt"
	"strings"

	eventv1alpha1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	v1alpha1 "github.com/bananaops/tracker/generated/proto/lock/v1alpha1"
	"github.com/bananaops/tracker/internal/auth/authz"
	"go.mongodb.org/mongo-driver/mongo"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// lockedError tells who holds lock. The event behind the lock is named unless
// it belongs to a service outside the scope of the caller.
func (e *Lock) lockedError(ctx context.Context, lock *v1alpha1.Lock) error {
	where := fmt.Sprintf("service %s is already locked", lock.GetService())
	if lock.GetEnvironment() != "" {
		where += " in " + lock.GetEnvironment()
	}
	if lock.GetEventId() != "" {
		event, err := e.eventStore.Get(ctx, map[string]interface{}{"metadata.id": lock.GetEventId()})
		if err == nil && authz.ScopeFromContext(ctx).Allows(event.GetAttributes().GetService()) {
			return status.Errorf(codes.AlreadyExists, "%s by the event %q (%s)", where, event.GetTitle(), lock.GetWho())
		}
	}
	if lock.GetResource() != "" {
		return status.Errorf(codes.AlreadyExists, "%s by %s (%s lock)", where, lock.GetWho(), lock.GetResource())
	}
	return status.Errorf(codes.AlreadyExists, "%s by %s", where, lock.GetWho())
}

// serviceLocks splits the locks of a service in an environment, whatever their
// resource: the one eventID holds, and one held by anybody else. The web
// interface writes environments in lower case, hence the case-insensitive match.
func (e *Lock) serviceLocks(ctx context.Context, service, environment, eventID string, own *v1alpha1.Lock) (mine, other *v1alpha1.Lock, err error) {
	locks, err := e.store.ListByService(ctx, service)
	if err != nil {
		return nil, nil, fmt.Errorf("cannot check the existing locks: %w", err)
	}
	for _, lock := range locks {
		switch {
		case !strings.EqualFold(lock.GetEnvironment(), environment):
		case lock.GetId() == own.GetId() && own != nil, eventID != "" && lock.GetEventId() == eventID:
			mine = lock
		default:
			other = lock
		}
	}
	return mine, other, nil
}

// lockForEvent locks the service of an event that starts. Any lock on the
// service in that environment refuses it, unless the event already holds it.
// created is nil when there was nothing to lock.
func (e *Lock) lockForEvent(ctx context.Context, a *eventv1alpha1.EventAttributes, who, eventID string) (created *v1alpha1.Lock, err error) {
	environment := a.GetEnvironment().String()
	mine, other, err := e.serviceLocks(ctx, a.GetService(), environment, eventID, nil)
	if err != nil {
		return nil, err
	}
	if other != nil {
		return nil, e.lockedError(ctx, other)
	}
	if mine != nil {
		return nil, nil
	}

	created, err = e.store.Create(ctx, &v1alpha1.Lock{
		Service: a.GetService(), Environment: environment, Resource: getResourceType(a.GetType()), Who: who, EventId: eventID,
	})
	if mongo.IsDuplicateKeyError(err) {
		return nil, status.Errorf(codes.AlreadyExists, "service %s is already locked in %s", a.GetService(), environment)
	}
	if err != nil {
		return nil, fmt.Errorf("cannot lock service %s: %w", a.GetService(), err)
	}

	// The unique index covers one resource. Look again for a lock another
	// request took on another resource meanwhile.
	_, other, err = e.serviceLocks(ctx, a.GetService(), environment, eventID, created)
	if err == nil && other != nil {
		err = e.lockedError(ctx, other)
	}
	if err != nil {
		e.undoLock(ctx, created)
		return nil, err
	}
	return created, nil
}

// undoLock removes a lock taken for a change that did not happen.
func (e *Lock) undoLock(ctx context.Context, lock *v1alpha1.Lock) {
	if lock == nil {
		return
	}
	if _, err := e.store.Unlock(ctx, map[string]interface{}{"id": lock.GetId()}); err != nil {
		e.logger.Error("failed to release the lock of an event that was not saved", "lock_id", lock.GetId(), "error", err)
	}
}

type observedKey struct{}

// withObservedDeployment marks a call that records a deployment happening
// elsewhere. Refusing it because the service is locked would not stop the
// deployment, only hide it: the event is saved without a lock, and its history
// tells what held the service.
func withObservedDeployment(ctx context.Context) context.Context {
	return context.WithValue(ctx, observedKey{}, true)
}

// observedConflict returns the comment to record in place of the refusal err,
// or "" when the refusal stands.
func observedConflict(ctx context.Context, err error) string {
	if ctx.Value(observedKey{}) == nil || status.Code(err) != codes.AlreadyExists {
		return ""
	}
	return "Deployed although " + status.Convert(err).Message()
}
