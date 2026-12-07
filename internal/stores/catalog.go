package store

import (
	"context"

	v1alpha1 "github.com/bananaops/tracker/generated/proto/catalog/v1alpha1"
	"github.com/bananaops/tracker/internal/auth"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

type CatalogStoreClient struct {
	collection *mongo.Collection
}

func NewStoreCatalog(collection string) (c *CatalogStoreClient) {
	return &CatalogStoreClient{
		collection: NewClient(collection),
	}
}

// NewStoreCatalogFromCollection wraps an existing collection (tests, custom wiring).
func NewStoreCatalogFromCollection(coll *mongo.Collection) *CatalogStoreClient {
	return &CatalogStoreClient{collection: coll}
}

// catalogServiceField is the document field holding the service name of a catalog entry.
const catalogServiceField = "name"

// List returns the Catalogs within scope.
func (c *CatalogStoreClient) List(ctx context.Context, scope auth.Scope) (results []*v1alpha1.Catalog, err error) {
	cursor, err := c.collection.Find(context.TODO(), scopedFilter(bson.D{}, scope, catalogServiceField))
	if err != nil {
		return nil, err
	}
	if err = cursor.All(context.TODO(), &results); err != nil {
		return
	}

	return
}

// Get an Catalog and creates it.  Returns the server's representation of the Catalog, and an error, if there is any.
func (c *CatalogStoreClient) Get(ctx context.Context, filter map[string]interface{}) (result *v1alpha1.Catalog, err error) {
	result = &v1alpha1.Catalog{}

	err = c.collection.FindOne(context.TODO(), filter).Decode(&result)
	return
}

func (c *CatalogStoreClient) Update(ctx context.Context, filter map[string]interface{}, catalogUpdate *v1alpha1.Catalog) (result *v1alpha1.Catalog, err error) {
	result = &v1alpha1.Catalog{}
	updateFilter := bson.D{{Key: "$set", Value: catalogUpdate}}
	// Options to enable upsert and return the document after update
	opts := options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After)
	err = c.collection.FindOneAndUpdate(ctx, filter, updateFilter, opts).Decode(&result)
	return
}

func (c *CatalogStoreClient) Delete(ctx context.Context, filter map[string]interface{}) (err error) {
	_, err = c.collection.DeleteOne(context.TODO(), filter)
	return
}
