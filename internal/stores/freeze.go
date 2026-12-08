package store

import (
	"context"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

const freezesCollection = "freezes"

// Freeze is a period during which changes should not start. No environment or
// no service means all of them.
type Freeze struct {
	ID           string    `bson:"_id"`
	Title        string    `bson:"title"`
	Description  string    `bson:"description"`
	Strict       bool      `bson:"strict"`
	Environments []string  `bson:"environments"`
	Services     []string  `bson:"services"`
	StartsAt     time.Time `bson:"startsAt"`
	EndsAt       time.Time `bson:"endsAt"`
	CreatedBy    string    `bson:"createdBy"`
}

// Covers reports whether the freeze concerns a service in an environment.
func (f Freeze) Covers(service, environment string) bool {
	return (len(f.Services) == 0 || slices.Contains(f.Services, service)) &&
		(len(f.Environments) == 0 || slices.ContainsFunc(f.Environments, func(e string) bool { return strings.EqualFold(e, environment) }))
}

// FreezeStore keeps the freezes.
type FreezeStore struct{ coll *mongo.Collection }

// NewFreezeStore returns the freeze store.
func NewFreezeStore() *FreezeStore { return NewFreezeStoreFromCollection(NewClient(freezesCollection)) }

// NewFreezeStoreFromCollection wraps an existing collection (tests).
func NewFreezeStoreFromCollection(coll *mongo.Collection) *FreezeStore {
	return &FreezeStore{coll: coll}
}

// List returns every freeze, latest start first.
func (s *FreezeStore) List(ctx context.Context) ([]Freeze, error) {
	return s.find(ctx, bson.M{})
}

// Active returns the freezes in force at now.
func (s *FreezeStore) Active(ctx context.Context, now time.Time) ([]Freeze, error) {
	return s.find(ctx, bson.M{"startsAt": bson.M{"$lte": now}, "endsAt": bson.M{"$gt": now}})
}

func (s *FreezeStore) find(ctx context.Context, filter bson.M) ([]Freeze, error) {
	cursor, err := s.coll.Find(ctx, filter, options.Find().SetSort(bson.D{{Key: "startsAt", Value: -1}}))
	if err != nil {
		return nil, err
	}
	var freezes []Freeze
	err = cursor.All(ctx, &freezes)
	return freezes, err
}

// Get returns a freeze, or mongo.ErrNoDocuments.
func (s *FreezeStore) Get(ctx context.Context, id string) (Freeze, error) {
	var f Freeze
	err := s.coll.FindOne(ctx, bson.M{"_id": id}).Decode(&f)
	return f, err
}

// Save replaces a freeze, or creates it when it has no id.
func (s *FreezeStore) Save(ctx context.Context, f Freeze) (Freeze, error) {
	if f.ID == "" {
		f.ID = uuid.NewString()
	}
	_, err := s.coll.ReplaceOne(ctx, bson.M{"_id": f.ID}, f, options.Replace().SetUpsert(true))
	return f, err
}

// Delete removes a freeze.
func (s *FreezeStore) Delete(ctx context.Context, id string) error {
	_, err := s.coll.DeleteOne(ctx, bson.M{"_id": id})
	return err
}
