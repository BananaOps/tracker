package auth

import "context"

type actorKey struct{}

// WithActor names the person an integration acts for. The integration is the
// principal and carries the permissions; the actor is who the changelog of an
// event credits. Only in-process callers can set it.
func WithActor(ctx context.Context, name string) context.Context {
	return context.WithValue(ctx, actorKey{}, name)
}

// ActorFromContext returns the name stored by WithActor, or "".
func ActorFromContext(ctx context.Context) string {
	name, _ := ctx.Value(actorKey{}).(string)
	return name
}
