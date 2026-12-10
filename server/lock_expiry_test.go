package server

import (
	"context"
	"testing"
	"time"

	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	lockv1 "github.com/bananaops/tracker/generated/proto/lock/v1alpha1"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"go.mongodb.org/mongo-driver/bson"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/durationpb"
)

func TestALockWithATTLExpires(t *testing.T) {
	db := scopeDB(t)
	x := lockEnv{newScopeServices(t, db), t}
	ctx := context.Background()
	ask := &lockv1.CreateLockRequest{Service: "checkout", Who: "alex", Environment: "production", Resource: "maintenance", Ttl: durationpb.New(time.Hour)}
	r, err := x.locks.CreateLock(lockCtx("CreateLock"), ask)
	require.NoError(t, err)
	assert.WithinDuration(t, time.Now().Add(time.Hour), r.Lock.ExpiresAt.AsTime(), time.Minute)

	// Until it ends, it blocks the service.
	err = x.set(x.create("Release", change(eventv1.Type_deployment, eventv1.Status_planned)), eventv1.Status_in_progress)
	require.Equal(t, codes.AlreadyExists, status.Code(err))

	// Once past its end, it is gone everywhere and the service is free.
	past := bson.D{{Key: "$set", Value: bson.D{{Key: "expiresat.seconds", Value: time.Now().Add(-time.Second).Unix()}}}}
	_, err = db.Collection("locks").UpdateOne(ctx, bson.D{{Key: "id", Value: r.Lock.Id}}, past)
	require.NoError(t, err)
	list, err := x.locks.ListLocks(lockCtx("ListLocks"), &lockv1.ListLocksRequest{})
	require.NoError(t, err)
	assert.Empty(t, list.Locks)
	_, err = x.locks.CreateLock(lockCtx("CreateLock"), ask)
	require.NoError(t, err, "the same lock can be taken again")
}

func TestALockTTLIsBounded(t *testing.T) {
	x := newLockEnv(t)
	for _, ttl := range []time.Duration{time.Second, 31 * 24 * time.Hour} {
		_, err := x.locks.CreateLock(lockCtx("CreateLock"), &lockv1.CreateLockRequest{Service: "checkout", Who: "alex", Environment: "production", Ttl: durationpb.New(ttl)})
		assert.Equal(t, codes.InvalidArgument, status.Code(err), ttl)
	}
	r, err := x.locks.CreateLock(lockCtx("CreateLock"), &lockv1.CreateLockRequest{Service: "checkout", Who: "alex", Environment: "production"})
	require.NoError(t, err)
	assert.Nil(t, r.Lock.ExpiresAt, "without a TTL, a lock stays until unlocked")
}
