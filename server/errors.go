package server

import (
	"context"
	"errors"
	"time"

	"go.mongodb.org/mongo-driver/mongo"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// writeTimeout bounds a write once it started.
const writeTimeout = 30 * time.Second

// writeContext keeps a write going when the client goes away: several steps
// follow each other (lock, event, changelog), and stopping halfway would leave
// a service locked by an event that does not exist.
func writeContext(ctx context.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.WithoutCancel(ctx), writeTimeout)
}

// validate applies the rules declared in the protos. The gateway calls the
// services without the gRPC interceptors, so each method calls it, right after
// authz.Authorize.
func validate(req any) error {
	if v, ok := req.(interface{ Validate() error }); ok {
		if err := v.Validate(); err != nil {
			return status.Error(codes.InvalidArgument, err.Error())
		}
	}
	return nil
}

// lookupError is the answer to a failed lookup: NotFound when the document does
// not exist, and the database error otherwise, so that an outage is not taken
// for a missing document.
func lookupError(err error, format string, args ...any) error {
	if errors.Is(err, mongo.ErrNoDocuments) {
		return status.Errorf(codes.NotFound, format, args...)
	}
	return status.Errorf(codes.Internal, "cannot read the database: %v", err)
}
