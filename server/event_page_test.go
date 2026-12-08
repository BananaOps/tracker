package server

import (
	"testing"
	"time"

	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/types/known/timestamppb"
	"google.golang.org/protobuf/types/known/wrapperspb"
)

func TestSearchEventsPagesAndStatuses(t *testing.T) {
	s := newScopeServices(t, scopeDB(t))
	for _, st := range []eventv1.Status{eventv1.Status_open, eventv1.Status_done, eventv1.Status_warning, eventv1.Status_open} {
		a := incident("svc")
		a.Status = st
		_, err := s.events.CreateEvent(eventCtx("CreateEvent"), &eventv1.CreateEventRequest{Title: st.String(), Attributes: a})
		require.NoError(t, err)
	}
	search := func(req *eventv1.SearchEventsRequest) *eventv1.SearchEventsResponse {
		req.Service = "svc"
		r, err := s.events.SearchEvents(eventCtx("SearchEvents"), req)
		require.NoError(t, err)
		return r
	}
	assert.Len(t, search(&eventv1.SearchEventsRequest{}).Events, 4)

	active := search(&eventv1.SearchEventsRequest{Statuses: []eventv1.Status{eventv1.Status_open, eventv1.Status_warning}})
	assert.Len(t, active.Events, 3)
	assert.EqualValues(t, 3, active.TotalCount)

	seen := map[string]bool{}
	for page := int32(1); page <= 2; page++ {
		r := search(&eventv1.SearchEventsRequest{PerPage: wrapperspb.UInt32(3), Page: wrapperspb.Int32(page)})
		assert.EqualValues(t, 4, r.TotalCount, "the total covers every page")
		for _, e := range r.Events {
			seen[e.Metadata.Id] = true
		}
	}
	assert.Len(t, seen, 4)
}

func TestPageBounds(t *testing.T) {
	for _, tc := range []struct {
		perPage    uint32
		page       int32
		size, want int64
	}{{0, 0, 1000, 1}, {50, 3, 50, 3}, {4_000_000_000, -2, 1000, 1}} {
		size, page := pageBounds(tc.perPage, tc.page, 1000)
		assert.Equal(t, []int64{tc.size, tc.want}, []int64{size, page})
	}
}

func TestDurationStartsWhenTheWorkDoes(t *testing.T) {
	now := time.Now()
	ago := func(d time.Duration) *timestamppb.Timestamp { return timestamppb.New(now.Add(-d)) }
	e := &eventv1.Event{Attributes: &eventv1.EventAttributes{}, Metadata: &eventv1.EventMetadata{CreatedAt: ago(72 * time.Hour)}}
	check := func(want time.Duration) {
		t.Helper()
		assert.Equal(t, want, now.Sub(startedAt(e, now)).Round(time.Second))
	}
	check(72 * time.Hour)
	e.Attributes.StartDate = ago(-time.Hour)
	check(72 * time.Hour)
	e.Attributes.StartDate = ago(time.Hour)
	check(time.Hour)
	e.Changelog = []*eventv1.ChangelogEntry{{ChangeType: eventv1.ChangeType_status_changed, NewValue: "in_progress", Timestamp: ago(10 * time.Minute)}}
	check(10 * time.Minute)
}
