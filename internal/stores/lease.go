package store

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

// LeaseStore hands out short leases, so that a scheduled task runs on a single
// replica of Tracker.
type LeaseStore struct{ coll *mongo.Collection }

// NewLeaseStore returns the lease store.
func NewLeaseStore() *LeaseStore { return NewLeaseStoreFromCollection(NewClient("leases")) }

// NewLeaseStoreFromCollection wraps an existing collection (tests).
func NewLeaseStoreFromCollection(coll *mongo.Collection) *LeaseStore { return &LeaseStore{coll: coll} }

// Acquire takes the lease of key for d. It returns false when another holder
// has it. A lease left by a crashed replica is free again once expired.
func (s *LeaseStore) Acquire(ctx context.Context, key string, d time.Duration) (bool, error) {
	now := time.Now()
	// No document matches while the lease is held: the upsert then tries to
	// insert a second document with the same _id and is refused.
	_, err := s.coll.UpdateOne(ctx,
		bson.M{"_id": key, "expires_at": bson.M{"$lte": now}},
		bson.M{"$set": bson.M{"expires_at": now.Add(d)}},
		options.Update().SetUpsert(true),
	)
	if mongo.IsDuplicateKeyError(err) {
		return false, nil
	}
	return err == nil, err
}

// Release frees the lease of key.
func (s *LeaseStore) Release(ctx context.Context, key string) error {
	_, err := s.coll.DeleteOne(ctx, bson.M{"_id": key})
	return err
}
