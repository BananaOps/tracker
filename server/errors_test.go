package server

import (
	"context"
	"testing"

	catalogv1 "github.com/bananaops/tracker/generated/proto/catalog/v1alpha1"
	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	lockv1 "github.com/bananaops/tracker/generated/proto/lock/v1alpha1"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

const unknownID = "00000000-0000-4000-8000-000000000000"

func TestErrorCodes(t *testing.T) {
	s := newScopeServices(t, scopeDB(t))
	e, err := s.events.CreateEvent(eventCtx("CreateEvent"), &eventv1.CreateEventRequest{Title: "e", Attributes: incident("svc"), SlackId: "C1-1"})
	require.NoError(t, err, "an empty related_id is valid")
	related := incident("svc")
	related.RelatedId = "not-a-uuid"

	for name, tc := range map[string]struct {
		code codes.Code
		call func() error
	}{
		"get event": {codes.NotFound, func() error {
			_, err := s.events.GetEvent(eventCtx("GetEvent"), &eventv1.GetEventRequest{Id: unknownID})
			return err
		}},
		"get by slack id": {codes.NotFound, func() error {
			_, err := s.events.GetEvent(eventCtx("GetEvent"), &eventv1.GetEventRequest{Id: "C9-9"})
			return err
		}},
		"update event": {codes.NotFound, func() error {
			_, err := s.events.UpdateEvent(eventCtx("UpdateEvent"), &eventv1.UpdateEventRequest{Id: unknownID, Attributes: incident("svc")})
			return err
		}},
		"changelog": {codes.NotFound, func() error {
			_, err := s.events.GetEventChangelog(eventCtx("GetEventChangelog"), &eventv1.GetEventChangelogRequest{Id: unknownID})
			return err
		}},
		"changelog id": {codes.InvalidArgument, func() error {
			_, err := s.events.GetEventChangelog(eventCtx("GetEventChangelog"), &eventv1.GetEventChangelogRequest{Id: "x"})
			return err
		}},
		"empty entry": {codes.InvalidArgument, func() error {
			_, err := s.events.AddChangelogEntry(eventCtx("AddChangelogEntry"), &eventv1.AddChangelogEntryRequest{Id: e.Event.Metadata.Id})
			return err
		}},
		"second slack id": {codes.AlreadyExists, func() error {
			_, err := s.events.AddSlackId(eventCtx("AddSlackId"), &eventv1.AddSlackIdRequest{Id: e.Event.Metadata.Id, SlackId: "C2-2"})
			return err
		}},
		"related id": {codes.InvalidArgument, func() error {
			_, err := s.events.CreateEvent(eventCtx("CreateEvent"), &eventv1.CreateEventRequest{Attributes: related})
			return err
		}},
		"search no filter": {codes.InvalidArgument, func() error {
			_, err := s.events.SearchEvents(eventCtx("SearchEvents"), &eventv1.SearchEventsRequest{})
			return err
		}},
		"stats no date": {codes.InvalidArgument, func() error {
			_, err := s.events.GetEventStats(eventCtx("GetEventStats"), &eventv1.GetEventStatsRequest{})
			return err
		}},
		"get lock": {codes.NotFound, func() error {
			_, err := s.locks.GetLock(lockCtx("GetLock"), &lockv1.GetLockRequest{Id: unknownID})
			return err
		}},
		"unlock": {codes.NotFound, func() error {
			_, err := s.locks.UnLock(lockCtx("UnLock"), &lockv1.UnLockRequest{Id: unknownID})
			return err
		}},
		"update lock": {codes.InvalidArgument, func() error {
			_, err := s.locks.UpdateLock(lockCtx("UpdateLock"), &lockv1.UpdateLockRequest{Id: "x"})
			return err
		}},
		"get catalog": {codes.NotFound, func() error {
			_, err := s.catalogs.GetCatalog(catalogCtx("GetCatalog"), &catalogv1.GetCatalogRequest{Name: "x"})
			return err
		}},
		"versions": {codes.NotFound, func() error {
			_, err := s.catalogs.UpdateVersions(catalogCtx("UpdateVersions"), &catalogv1.UpdateVersionsRequest{Name: "x"})
			return err
		}},
		"nameless catalog": {codes.InvalidArgument, func() error {
			_, err := s.catalogs.CreateUpdateCatalog(catalogCtx("CreateUpdateCatalog"), &catalogv1.CreateUpdateCatalogRequest{})
			return err
		}},
	} {
		err := tc.call()
		assert.Equal(t, tc.code, status.Code(err), "%s: %v", name, err)
	}
}

func TestACancelledReadStopsAndAWriteCompletes(t *testing.T) {
	s := newScopeServices(t, scopeDB(t))
	gone := func(rpc string) context.Context {
		ctx, cancel := context.WithCancel(eventCtx(rpc))
		cancel()
		return ctx
	}
	_, err := s.events.CreateEvent(gone("CreateEvent"), &eventv1.CreateEventRequest{Title: "e", Attributes: change(eventv1.Type_deployment, eventv1.Status_start)})
	require.NoError(t, err)
	_, err = s.events.ListEvents(gone("ListEvents"), &eventv1.ListEventsRequest{})
	require.ErrorIs(t, err, context.Canceled)
}
