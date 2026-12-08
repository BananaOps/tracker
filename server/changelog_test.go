package server

import (
	"context"
	"testing"
	"time"

	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	"github.com/bananaops/tracker/internal/auth"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/types/known/timestamppb"
)

func TestChangelogIsSignedByTheCaller(t *testing.T) {
	s := newScopeServices(t, scopeDB(t))
	as := func(p auth.Principal, rpc string) context.Context {
		return scopeCtx(p, "/tracker.event.v1alpha1.EventService/"+rpc)
	}
	user := allScopePrincipal() // username: scoped
	visitor := auth.Anonymous(auth.AllPermissions())

	r, err := s.events.CreateEvent(as(user, "CreateEvent"), &eventv1.CreateEventRequest{Title: "e", Attributes: incident("svc")})
	require.NoError(t, err)
	id := r.Event.Metadata.Id
	assert.Equal(t, "audit", r.Event.Attributes.Owner, "the owner stays what the client says")
	assert.Equal(t, "scoped", r.Event.Changelog[0].User)

	forge := func(p auth.Principal) *eventv1.ChangelogEntry {
		r, err := s.events.AddChangelogEntry(as(p, "AddChangelogEntry"), &eventv1.AddChangelogEntryRequest{Id: id, Entry: &eventv1.ChangelogEntry{
			User: "boss", ChangeType: eventv1.ChangeType_approved, Timestamp: timestamppb.New(time.Unix(0, 0)),
		}})
		require.NoError(t, err)
		return r.Event.Changelog[len(r.Event.Changelog)-1]
	}
	entry := forge(user)
	assert.Equal(t, "scoped", entry.User)
	assert.WithinDuration(t, time.Now(), entry.Timestamp.AsTime(), time.Minute)
	assert.Equal(t, "boss", forge(visitor).User, "a visitor can only give a name")

	// Changing the owner is not an approval.
	a := incident("svc")
	a.Owner = "boss"
	u, err := s.events.UpdateEvent(as(user, "UpdateEvent"), &eventv1.UpdateEventRequest{Id: id, Title: "e", Attributes: a})
	require.NoError(t, err)
	last := u.Event.Changelog[len(u.Event.Changelog)-1]
	assert.Equal(t, eventv1.ChangeType_updated, last.ChangeType)
	assert.Equal(t, []string{"scoped", "owner", "audit", "boss"}, []string{last.User, last.Field, last.OldValue, last.NewValue})
}
