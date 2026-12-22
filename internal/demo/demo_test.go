package demo

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	store "github.com/bananaops/tracker/internal/stores"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

var now = time.Date(2026, 12, 22, 14, 26, 0, 0, time.UTC)

func TestBuildTellsTheStoryOfTheDay(t *testing.T) {
	data := Build(now)

	var deploy, incident *eventv1.Event
	for _, e := range data.Events {
		if e.Title == "Deploy payment-api v2.4.0" {
			deploy = e
		}
		if e.Title == "payment-api answers slowly" {
			incident = e
		}
	}
	require.NotNil(t, deploy)
	require.NotNil(t, incident)
	assert.Equal(t, deploy.Metadata.Id, incident.Attributes.RelatedId)
	assert.Equal(t, eventv1.Status_open, incident.Attributes.Status)
	assert.Equal(t, eventv1.Priority_P1, incident.Attributes.Priority)
	assert.True(t, incident.Attributes.Impact)
	assert.Equal(t, 12*time.Minute, now.Sub(incident.Attributes.StartDate.AsTime()))

	require.NotEmpty(t, data.Locks)
	assert.Equal(t, incident.Metadata.Id, data.Locks[0].EventId)
}

func TestBuildIsConsistent(t *testing.T) {
	data := Build(now)
	assert.Greater(t, len(data.Events), 150, "a month of history")

	ids := map[string]bool{}
	types := map[eventv1.Type]int{}
	for _, e := range data.Events {
		require.NotEmpty(t, e.Metadata.Id)
		assert.False(t, ids[e.Metadata.Id], "duplicate id %s", e.Metadata.Id)
		ids[e.Metadata.Id] = true
		types[e.Attributes.Type]++
		assert.False(t, e.Metadata.CreatedAt.AsTime().After(now), "%s created in the future", e.Title)
		if e.Attributes.EndDate != nil {
			assert.False(t, e.Attributes.EndDate.AsTime().Before(e.Attributes.StartDate.AsTime()), "%s ends before it starts", e.Title)
		}
	}
	for _, typ := range []eventv1.Type{eventv1.Type_deployment, eventv1.Type_operation, eventv1.Type_drift, eventv1.Type_incident, eventv1.Type_rpa_usage} {
		assert.Positive(t, types[typ], "no %s", typ)
	}
	for _, e := range data.Events {
		if e.Attributes.RelatedId != "" {
			assert.True(t, ids[e.Attributes.RelatedId], "%s points to an unknown event", e.Title)
		}
	}

	// The same story on every call, only the dates move. The amount of
	// activity follows the weekdays: compare with the same day a week later.
	later := Build(now.AddDate(0, 0, 7))
	require.Len(t, later.Events, len(data.Events))
	assert.Equal(t, data.Events[10].Title, later.Events[10].Title)
}

func TestBuildCatalogMatchesTheWebsite(t *testing.T) {
	// auth-service: four services fail directly with it, three in cascade.
	needs := map[string][]string{}
	for _, c := range Build(now).Catalogs {
		needs[c.Name] = c.DependenciesIn
	}
	direct := map[string]bool{}
	for name, deps := range needs {
		for _, d := range deps {
			if d == "auth-service" {
				direct[name] = true
			}
		}
	}
	assert.Len(t, direct, 4)
	cascade := map[string]bool{}
	for changed := true; changed; {
		changed = false
		for name, deps := range needs {
			for _, d := range deps {
				if (direct[d] || cascade[d]) && !direct[name] && !cascade[name] {
					cascade[name], changed = true, true
				}
			}
		}
	}
	assert.Len(t, cascade, 3)
}

func TestBuildFreezes(t *testing.T) {
	for _, f := range Build(now).Freezes {
		_, _, ok := f.Next(now)
		assert.True(t, ok, "%s is already over", f.Title)
	}
}

func TestSeedReplacesTheData(t *testing.T) {
	uri := os.Getenv("MONGO_TEST_URI")
	if uri == "" {
		t.Skip("MONGO_TEST_URI not set")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	client, err := mongo.Connect(ctx, options.Client().ApplyURI(uri))
	require.NoError(t, err)
	db := client.Database(fmt.Sprintf("tracker_test_%d", time.Now().UnixNano()))
	t.Cleanup(func() {
		_ = db.Drop(context.Background())
		_ = client.Disconnect(context.Background())
	})
	require.NoError(t, store.EnsureIndexes(ctx, db))
	cols := Collections{Events: "events", Catalog: "catalog", Locks: "locks", Freezes: store.FreezesCollection}

	_, err = db.Collection("users").InsertOne(ctx, bson.M{"name": "admin"})
	require.NoError(t, err)
	_, err = db.Collection("events").InsertOne(ctx, bson.M{"title": "left over"})
	require.NoError(t, err)

	_, err = Seed(ctx, db, cols, now)
	require.NoError(t, err)
	// A second seed, as on a restart, must not trip the unique indexes.
	data, err := Seed(ctx, db, cols, now.Add(time.Hour))
	require.NoError(t, err)

	count := func(name string) int64 {
		n, err := db.Collection(name).CountDocuments(ctx, bson.D{})
		require.NoError(t, err)
		return n
	}
	assert.EqualValues(t, len(data.Events), count("events"))
	assert.EqualValues(t, len(data.Catalogs), count("catalog"))
	assert.EqualValues(t, len(data.Locks), count("locks"))
	assert.EqualValues(t, len(data.Freezes), count(store.FreezesCollection))
	assert.EqualValues(t, 1, count("users"), "users are kept")

	events := store.NewStoreEventFromCollection(db.Collection("events"))
	got, err := events.Get(ctx, map[string]interface{}{"metadata.id": data.Events[0].Metadata.Id})
	require.NoError(t, err)
	assert.Equal(t, data.Events[0].Title, got.Title)
}

func TestBuildCatalogVersionsFollowTheDeployments(t *testing.T) {
	data := Build(now)
	versions := map[string]string{}
	for _, c := range data.Catalogs {
		versions[c.Name] = c.Version
	}
	assert.Equal(t, "v2.4.0", versions["payment-api"])
	assert.Equal(t, "v4.12.0", versions["checkout"])
	var latest *eventv1.Event
	for _, e := range data.Events {
		a := e.Attributes
		if a.Service == "user-service" && a.Type == eventv1.Type_deployment && a.Environment == eventv1.Environment_production && a.Status == eventv1.Status_success &&
			(latest == nil || a.StartDate.AsTime().After(latest.Attributes.StartDate.AsTime())) {
			latest = e
		}
	}
	require.NotNil(t, latest)
	assert.Equal(t, "Deploy user-service "+versions["user-service"], latest.Title)
}
