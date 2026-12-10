package store

import (
	"context"
	"time"

	v1alpha1 "github.com/bananaops/tracker/generated/proto/lock/v1alpha1"
	"github.com/bananaops/tracker/internal/auth"
	"google.golang.org/protobuf/types/known/timestamppb"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/google/uuid"
)

type LockStoreClient struct {
	collection *mongo.Collection
}

func NewStoreLock(collection string) (c *LockStoreClient) {
	return &LockStoreClient{
		collection: NewClient(collection),
	}
}

// NewStoreLockFromCollection wraps an existing collection (tests, custom wiring).
func NewStoreLockFromCollection(coll *mongo.Collection) *LockStoreClient {
	return &LockStoreClient{collection: coll}
}

// lockServiceField is the document field holding the service of a lock.
const lockServiceField = "service"

// expiredField holds the end of a lock, as a protobuf timestamp.
const expiredField = "expiresat.seconds"

// purgeExpired removes the locks past their end. It runs before every read,
// so an expired lock never blocks anything, without depending on a TTL index
// (the end is not a BSON date) nor on its timing.
func (c *LockStoreClient) purgeExpired(ctx context.Context) error {
	_, err := c.collection.DeleteMany(ctx, bson.D{{Key: expiredField, Value: bson.D{{Key: "$lte", Value: time.Now().Unix()}}}})
	return err
}

// List returns the Locks of the services in scope.
func (c *LockStoreClient) List(ctx context.Context, scope auth.Scope) (results []*v1alpha1.Lock, err error) {
	if err := c.purgeExpired(ctx); err != nil {
		return nil, err
	}
	cursor, err := c.collection.Find(ctx, scopedFilter(bson.D{}, scope, lockServiceField))
	if err != nil {
		return nil, err
	}
	if err = cursor.All(ctx, &results); err != nil {
		return
	}

	return
}

// ListByService returns every lock of a service.
func (c *LockStoreClient) ListByService(ctx context.Context, service string) (results []*v1alpha1.Lock, err error) {
	if err := c.purgeExpired(ctx); err != nil {
		return nil, err
	}
	cursor, err := c.collection.Find(ctx, bson.D{{Key: "service", Value: service}})
	if err != nil {
		return nil, err
	}
	err = cursor.All(ctx, &results)
	return results, err
}

// UnlockEvent removes the locks of an event, except the lock keepID.
func (c *LockStoreClient) UnlockEvent(ctx context.Context, eventID, keepID string) (int64, error) {
	r, err := c.collection.DeleteMany(ctx, bson.D{
		{Key: "eventid", Value: eventID},
		{Key: "id", Value: bson.D{{Key: "$ne", Value: keepID}}},
	})
	if err != nil {
		return 0, err
	}
	return r.DeletedCount, nil
}

// Create takes the representation of an Lock and creates it.  Returns the server's representation of the Lock, and an error, if there is any.
func (c *LockStoreClient) Create(ctx context.Context, lockInsert *v1alpha1.Lock) (result *v1alpha1.Lock, err error) {

	// An expired lock on the same service would trip the unique index.
	if err := c.purgeExpired(ctx); err != nil {
		return nil, err
	}
	result = &v1alpha1.Lock{}
	id := uuid.New()
	lockInsert.Id = id.String()
	lockInsert.CreatedAt = timestamppb.Now()

	_, err = c.collection.InsertOne(ctx, lockInsert)
	if err != nil {
		return nil, err
	}

	err = c.collection.FindOne(ctx, map[string]interface{}{"id": &lockInsert.Id}).Decode(&result)
	if err != nil {
		return
	}

	return
}

// Get an Lock and creates it.  Returns the server's representation of the Lock, and an error, if there is any.
func (c *LockStoreClient) Get(ctx context.Context, filter map[string]interface{}) (result *v1alpha1.Lock, err error) {
	if err := c.purgeExpired(ctx); err != nil {
		return nil, err
	}
	result = &v1alpha1.Lock{}

	err = c.collection.FindOne(ctx, filter).Decode(&result)
	return
}

// Search and returns the list of Locks that match those selectors.
func (c *LockStoreClient) Unlock(ctx context.Context, filter map[string]interface{}) (count int64, err error) {

	cursor, err := c.collection.DeleteOne(ctx, filter)
	if err != nil {
		return
	}

	return cursor.DeletedCount, nil
}

func (c *LockStoreClient) Update(ctx context.Context, filter map[string]interface{}, lockUpdate *v1alpha1.Lock) (result *v1alpha1.Lock, err error) {
	result = &v1alpha1.Lock{}
	updateFilter := bson.D{{Key: "$set", Value: lockUpdate}}
	err = c.collection.FindOneAndUpdate(ctx, filter, updateFilter, options.FindOneAndUpdate().SetReturnDocument(options.After)).Decode(&result)
	return
}
