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

// FreezesCollection holds the change freezes.
const FreezesCollection = "freezes"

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
	// RepeatWeeks brings the period back every n weeks; 0 is once.
	RepeatWeeks int        `bson:"repeatWeeks,omitempty"`
	RepeatUntil *time.Time `bson:"repeatUntil,omitempty"`
	TimeZone    string     `bson:"timeZone,omitempty"`
}

// occurrence returns the k-th period of a freeze, k from 0. The hours stay
// the same in its time zone, across daylight saving changes.
func (f Freeze) occurrence(k int) (time.Time, time.Time) {
	if k == 0 || f.RepeatWeeks == 0 {
		return f.StartsAt, f.EndsAt
	}
	loc, err := time.LoadLocation(f.TimeZone)
	if err != nil {
		loc = time.UTC
	}
	shift := func(t time.Time) time.Time {
		t = t.In(loc)
		return time.Date(t.Year(), t.Month(), t.Day()+7*f.RepeatWeeks*k, t.Hour(), t.Minute(), t.Second(), t.Nanosecond(), loc)
	}
	return shift(f.StartsAt), shift(f.EndsAt)
}

// Next returns the period in force at now, or else the next one; ok is false
// when the freeze is over.
func (f Freeze) Next(now time.Time) (start, end time.Time, ok bool) {
	if f.RepeatWeeks == 0 || now.Before(f.StartsAt) {
		return f.StartsAt, f.EndsAt, f.EndsAt.After(now)
	}
	// Daylight saving moves a period by an hour at most: start one before.
	period := time.Duration(f.RepeatWeeks) * 7 * 24 * time.Hour
	for k := max(int(now.Sub(f.StartsAt)/period)-1, 0); ; k++ {
		start, end = f.occurrence(k)
		if f.RepeatUntil != nil && start.After(*f.RepeatUntil) {
			return start, end, false
		}
		if end.After(now) {
			return start, end, true
		}
	}
}

// At returns the freeze as it is in force at now, with the dates of that
// period; ok is false when it is not in force.
func (f Freeze) At(now time.Time) (Freeze, bool) {
	start, end, ok := f.Next(now)
	if !ok || start.After(now) {
		return f, false
	}
	f.StartsAt, f.EndsAt = start, end
	return f, true
}

// Covers reports whether the freeze concerns a service in an environment.
func (f Freeze) Covers(service, environment string) bool {
	return (len(f.Services) == 0 || slices.Contains(f.Services, service)) &&
		(len(f.Environments) == 0 || slices.ContainsFunc(f.Environments, func(e string) bool { return strings.EqualFold(e, environment) }))
}

// FreezeStore keeps the freezes.
type FreezeStore struct{ coll *mongo.Collection }

// NewFreezeStore returns the freeze store.
func NewFreezeStore() *FreezeStore { return NewFreezeStoreFromCollection(NewClient(FreezesCollection)) }

// NewFreezeStoreFromCollection wraps an existing collection (tests).
func NewFreezeStoreFromCollection(coll *mongo.Collection) *FreezeStore {
	return &FreezeStore{coll: coll}
}

// List returns every freeze, latest start first.
func (s *FreezeStore) List(ctx context.Context) ([]Freeze, error) {
	return s.find(ctx, bson.M{})
}

// Active returns the freezes in force at now, each with the dates of its
// current period.
func (s *FreezeStore) Active(ctx context.Context, now time.Time) ([]Freeze, error) {
	candidates, err := s.find(ctx, bson.M{"startsAt": bson.M{"$lte": now}, "$or": bson.A{
		bson.M{"endsAt": bson.M{"$gt": now}},
		bson.M{"repeatWeeks": bson.M{"$gt": 0}},
	}})
	if err != nil {
		return nil, err
	}
	var active []Freeze
	for _, f := range candidates {
		if current, ok := f.At(now); ok {
			active = append(active, current)
		}
	}
	return active, nil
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
