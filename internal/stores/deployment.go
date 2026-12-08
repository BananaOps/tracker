package store

import (
	"context"
	"errors"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

const (
	integrationDeploymentsCollection = "integration_deployments"
	// integrationDeploymentTTL is how long the state of a deployment is kept
	// after its last notification.
	integrationDeploymentTTL = 90 * 24 * time.Hour
)

// Deployment is what is known of a deployment announced by a webhook: its
// event, and the last notification applied.
type Deployment struct {
	Key       string    `bson:"_id"`
	EventID   string    `bson:"eventId"`
	Rank      int       `bson:"rank"`
	At        time.Time `bson:"at"`
	UpdatedAt time.Time `bson:"updatedAt"`
}

// DeploymentStore keeps the deployments announced by webhooks.
type DeploymentStore struct{ coll *mongo.Collection }

// NewDeploymentStore returns the deployment store.
func NewDeploymentStore() *DeploymentStore {
	return NewDeploymentStoreFromCollection(NewClient(integrationDeploymentsCollection))
}

// NewDeploymentStoreFromCollection wraps an existing collection (tests).
func NewDeploymentStoreFromCollection(coll *mongo.Collection) *DeploymentStore {
	return &DeploymentStore{coll: coll}
}

// Get returns the deployment, or nil when it is unknown.
func (s *DeploymentStore) Get(ctx context.Context, key string) (*Deployment, error) {
	var d Deployment
	err := s.coll.FindOne(ctx, bson.M{"_id": key}).Decode(&d)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &d, nil
}

// Save creates or replaces the deployment.
func (s *DeploymentStore) Save(ctx context.Context, d Deployment) error {
	d.UpdatedAt = time.Now().UTC()
	_, err := s.coll.ReplaceOne(ctx, bson.M{"_id": d.Key}, d, options.Replace().SetUpsert(true))
	return err
}
