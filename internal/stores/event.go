package store

import (
	"context"

	v1alpha1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	"google.golang.org/protobuf/types/known/timestamppb"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/bananaops/tracker/internal/auth"
	"github.com/google/uuid"
)

type EventStoreClient struct {
	collection *mongo.Collection
}

// eventServiceField is the document field holding the service of an event.
const eventServiceField = "attributes.service"

func NewStoreEvent(collection string) (c *EventStoreClient) {
	return &EventStoreClient{
		collection: NewClient(collection),
	}
}

// NewStoreEventFromCollection wraps an existing collection (tests, custom wiring).
func NewStoreEventFromCollection(coll *mongo.Collection) *EventStoreClient {
	return &EventStoreClient{collection: coll}
}

// List returns every event in scope. It is unbounded: only for small
// collections and tests.
func (c *EventStoreClient) List(ctx context.Context, scope auth.Scope) (results []*v1alpha1.Event, err error) {
	return c.Search(ctx, scope, map[string]interface{}{})
}

// ListPage returns one page of events, newest first, and the number of
// events in scope. page starts at 1.
func (c *EventStoreClient) ListPage(ctx context.Context, scope auth.Scope, perPage, page int64) ([]*v1alpha1.Event, int64, error) {
	return c.SearchPage(ctx, scope, bson.D{}, perPage, page)
}

// SearchPage returns one page of the events that match filter, newest first,
// and how many match. page starts at 1.
func (c *EventStoreClient) SearchPage(ctx context.Context, scope auth.Scope, filter interface{}, perPage, page int64) (results []*v1alpha1.Event, total int64, err error) {
	scoped := scopedFilter(filter, scope, eventServiceField)
	opts := options.Find().
		SetSort(bson.D{{Key: "metadata.createdat.seconds", Value: -1}, {Key: "_id", Value: -1}}).
		SetSkip((page - 1) * perPage).
		SetLimit(perPage)
	cursor, err := c.collection.Find(ctx, scoped, opts)
	if err != nil {
		return nil, 0, err
	}
	if err = cursor.All(ctx, &results); err != nil {
		return nil, 0, err
	}
	// A first page that is not full holds everything: no need to count.
	if page == 1 && int64(len(results)) < perPage {
		return results, int64(len(results)), nil
	}
	total, err = c.collection.CountDocuments(ctx, scoped)
	return results, total, err
}

// Create takes the representation of an Event and creates it.  Returns the server's representation of the Event, and an error, if there is any.
func (c *EventStoreClient) Create(ctx context.Context, eventInsert *v1alpha1.Event) (result *v1alpha1.Event, err error) {
	result = &v1alpha1.Event{}
	id := uuid.New()
	eventInsert.Metadata.Id = id.String()
	eventInsert.Metadata.CreatedAt = timestamppb.Now()

	_, err = c.collection.InsertOne(ctx, eventInsert)
	if err != nil {
		return nil, err
	}

	err = c.collection.FindOne(ctx, map[string]interface{}{"metadata.id": &eventInsert.Metadata.Id}).Decode(&result)
	if err != nil {
		return
	}

	return
}

// Get an Event and creates it.  Returns the server's representation of the Event, and an error, if there is any.
func (c *EventStoreClient) Get(ctx context.Context, filter map[string]interface{}) (result *v1alpha1.Event, err error) {
	result = &v1alpha1.Event{}

	err = c.collection.FindOne(ctx, filter).Decode(&result)
	return
}

// Search and returns the list of Events that match those selectors.
func (c *EventStoreClient) Search(ctx context.Context, scope auth.Scope, filter map[string]interface{}) (results []*v1alpha1.Event, err error) {

	cursor, err := c.collection.Find(ctx, scopedFilter(filter, scope, eventServiceField))
	if err != nil {
		return
	}
	if err = cursor.All(ctx, &results); err != nil {
		return
	}
	defer cursor.Close(ctx)

	return
}

func (c *EventStoreClient) Update(ctx context.Context, filter map[string]interface{}, eventUpdate *v1alpha1.Event) (result *v1alpha1.Event, err error) {
	result = &v1alpha1.Event{}
	updateFilter := bson.D{{Key: "$set", Value: eventUpdate}}
	err = c.collection.FindOneAndUpdate(ctx, filter, updateFilter, options.FindOneAndUpdate().SetReturnDocument(options.After)).Decode(&result)
	return
}

func (c *EventStoreClient) Delete(ctx context.Context, filter map[string]interface{}) (err error) {
	_, err = c.collection.DeleteOne(ctx, filter)
	return
}

// CountWithFilter counts events matching the given filter
func (c *EventStoreClient) CountWithFilter(ctx context.Context, scope auth.Scope, filter bson.D) (int64, error) {
	return c.collection.CountDocuments(ctx, scopedFilter(filter, scope, eventServiceField))
}

// MonthlyStatsResult represents a single month's statistics
type MonthlyStatsResult struct {
	Year    int32  `bson:"year"`
	Month   int32  `bson:"month"`
	Service string `bson:"service,omitempty"`
	Count   int64  `bson:"count"`
}

// AggregateByMonth aggregates events by month with optional service grouping
func (c *EventStoreClient) AggregateByMonth(ctx context.Context, scope auth.Scope, matchFilter bson.D, groupByService bool) ([]MonthlyStatsResult, error) {
	// Build the group stage
	groupID := bson.D{
		{Key: "year", Value: bson.D{{Key: "$year", Value: bson.D{{Key: "$toDate", Value: bson.D{{Key: "$multiply", Value: bson.A{"$metadata.createdat.seconds", 1000}}}}}}}},
		{Key: "month", Value: bson.D{{Key: "$month", Value: bson.D{{Key: "$toDate", Value: bson.D{{Key: "$multiply", Value: bson.A{"$metadata.createdat.seconds", 1000}}}}}}}},
	}

	if groupByService {
		groupID = append(groupID, bson.E{Key: "service", Value: "$attributes.service"})
	}

	pipeline := mongo.Pipeline{
		{{Key: "$match", Value: scopedFilter(matchFilter, scope, eventServiceField)}},
		{{Key: "$group", Value: bson.D{
			{Key: "_id", Value: groupID},
			{Key: "count", Value: bson.D{{Key: "$sum", Value: 1}}},
		}}},
		{{Key: "$project", Value: bson.D{
			{Key: "_id", Value: 0},
			{Key: "year", Value: "$_id.year"},
			{Key: "month", Value: "$_id.month"},
			{Key: "service", Value: "$_id.service"},
			{Key: "count", Value: 1},
		}}},
		{{Key: "$sort", Value: bson.D{
			{Key: "year", Value: 1},
			{Key: "month", Value: 1},
			{Key: "service", Value: 1},
		}}},
	}

	cursor, err := c.collection.Aggregate(ctx, pipeline)
	if err != nil {
		return nil, err
	}
	defer cursor.Close(ctx)

	var results []MonthlyStatsResult
	if err = cursor.All(ctx, &results); err != nil {
		return nil, err
	}

	return results, nil
}
