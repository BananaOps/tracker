package server

import (
	"testing"
	"time"

	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	freezev1 "github.com/bananaops/tracker/generated/proto/freeze/v1alpha1"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/timestamppb"
)

func pastFreeze(services ...string) *freezev1.Freeze {
	return &freezev1.Freeze{Title: "Past", Services: services, StartsAt: timestamppb.New(time.Unix(0, 0)), EndsAt: timestamppb.New(time.Unix(60, 0))}
}

func (x lockEnv) freeze(f *freezev1.Freeze) *freezev1.Freeze {
	x.t.Helper()
	if f.StartsAt == nil {
		f.StartsAt, f.EndsAt = timestamppb.New(time.Now().Add(-time.Hour)), timestamppb.New(time.Now().Add(time.Hour))
	}
	r, err := x.freezes.CreateFreeze(scopeCtx(allScopePrincipal(), guardFreezeSvc+"CreateFreeze"), &freezev1.CreateFreezeRequest{Freeze: f})
	require.NoError(x.t, err)
	return r.Freeze
}

func TestStrictFreezeNeedsAJustification(t *testing.T) {
	x := newLockEnv(t)
	x.freeze(&freezev1.Freeze{Title: "Heads up"})
	f := x.freeze(&freezev1.Freeze{Title: "Holidays", Strict: true, Environments: []string{"PRODUCTION"}})
	assert.Equal(t, []string{"production"}, f.Environments)
	assert.Equal(t, "scoped", f.CreatedBy)

	// Planning is free, starting is not.
	e := x.create("Release", change(eventv1.Type_deployment, eventv1.Status_planned))
	err := x.set(e, eventv1.Status_in_progress)
	require.Equal(t, codes.FailedPrecondition, status.Code(err))
	assert.Contains(t, status.Convert(err).Message(), `cannot set the event to in_progress: service checkout is frozen in production until`)
	assert.Contains(t, status.Convert(err).Message(), `by the freeze "Holidays". A justification is required`)
	assert.Empty(t, x.locked("checkout"))

	r, err := x.events.UpdateEvent(eventCtx("UpdateEvent"), &eventv1.UpdateEventRequest{Id: e.Metadata.Id, Title: e.Title, Attributes: e.Attributes, FreezeJustification: " payment outage "})
	require.NoError(t, err)
	comments := []string{}
	for _, entry := range r.Event.Changelog {
		comments = append(comments, entry.Comment)
	}
	assert.Contains(t, comments, `Started during the freeze "Holidays": payment outage`)
	require.NoError(t, x.set(e, eventv1.Status_success), "finishing needs nothing")

	start := change(eventv1.Type_operation, eventv1.Status_start)
	_, err = x.events.CreateEvent(eventCtx("CreateEvent"), &eventv1.CreateEventRequest{Title: "Restart", Attributes: start})
	require.Equal(t, codes.FailedPrecondition, status.Code(err))
	_, err = x.events.CreateEvent(withObservedDeployment(eventCtx("CreateEvent")), &eventv1.CreateEventRequest{Title: "From GitLab", Attributes: start})
	require.NoError(t, err, "a deployment that already happens is recorded")

	// Incidents are never blocked, and another environment only has the soft freeze.
	x.create("Outage", change(eventv1.Type_incident, eventv1.Status_start))
	uat := change(eventv1.Type_deployment, eventv1.Status_start)
	uat.Environment = eventv1.Environment_UAT
	soft := x.create("UAT", uat)
	assert.Equal(t, `Started during the freeze "Heads up"`, soft.Changelog[1].Comment)
}

func TestFreezeOfOtherServicesOrTimes(t *testing.T) {
	x := newLockEnv(t)
	x.freeze(&freezev1.Freeze{Title: "Billing", Strict: true, Services: []string{"billing"}})
	past := pastFreeze()
	past.Strict = true
	x.freeze(past)
	assert.Len(t, x.create("Release", change(eventv1.Type_deployment, eventv1.Status_start)).Changelog, 1)

	for _, bad := range []*freezev1.Freeze{
		{Title: " ", StartsAt: past.StartsAt, EndsAt: past.EndsAt},
		{Title: "x", StartsAt: past.EndsAt, EndsAt: past.StartsAt},
		{Title: "x", StartsAt: past.StartsAt, EndsAt: past.EndsAt, Environments: []string{"moon"}},
		{Title: "x"},
	} {
		_, err := x.freezes.CreateFreeze(scopeCtx(allScopePrincipal(), guardFreezeSvc+"CreateFreeze"), &freezev1.CreateFreezeRequest{Freeze: bad})
		assert.Equal(t, codes.InvalidArgument, status.Code(err), "%v", bad)
	}
	_, err := x.freezes.CreateFreeze(scopeCtx(scopedPrincipal("checkout"), guardFreezeSvc+"CreateFreeze"), &freezev1.CreateFreezeRequest{Freeze: pastFreeze()})
	assert.Equal(t, codes.PermissionDenied, status.Code(err), "a restricted team cannot freeze everything")
}

func TestARepeatedFreezeBlocksEachPeriod(t *testing.T) {
	x := newLockEnv(t)
	// Started three weeks ago, for two hours, every week: in force now.
	x.freeze(&freezev1.Freeze{Title: "Weekly window", Strict: true, RepeatWeeks: 1, TimeZone: "Europe/Paris",
		StartsAt: timestamppb.New(time.Now().Add(-21*24*time.Hour - time.Hour)), EndsAt: timestamppb.New(time.Now().Add(-21*24*time.Hour + time.Hour))})
	e := x.create("Release", change(eventv1.Type_deployment, eventv1.Status_planned))
	err := x.set(e, eventv1.Status_in_progress)
	require.Equal(t, codes.FailedPrecondition, status.Code(err))
	assert.Contains(t, status.Convert(err).Message(), `by the freeze "Weekly window"`)

	list, err := x.freezes.ListFreezes(scopeCtx(allScopePrincipal(), guardFreezeSvc+"ListFreezes"), &freezev1.ListFreezesRequest{})
	require.NoError(t, err)
	require.Len(t, list.Freezes, 1)
	assert.WithinDuration(t, time.Now().Add(time.Hour), list.Freezes[0].NextEndsAt.AsTime(), time.Minute, "the period in force")
}

func TestARepeatedFreezeIsChecked(t *testing.T) {
	x := newLockEnv(t)
	at := func(h int) *timestamppb.Timestamp {
		return timestamppb.New(time.Date(2026, 1, 2, h, 0, 0, 0, time.UTC))
	}
	for name, f := range map[string]*freezev1.Freeze{
		"longer than its period": {RepeatWeeks: 1, StartsAt: at(0), EndsAt: timestamppb.New(time.Date(2026, 1, 9, 1, 0, 0, 0, time.UTC))},
		"unknown zone":           {RepeatWeeks: 1, StartsAt: at(0), EndsAt: at(2), TimeZone: "Mars/Olympus"},
		"ends before it starts":  {RepeatWeeks: 1, StartsAt: at(0), EndsAt: at(2), RepeatUntil: timestamppb.New(time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC))},
		"every 5 weeks":          {RepeatWeeks: 5, StartsAt: at(0), EndsAt: at(2)},
	} {
		f.Title = name
		_, err := x.freezes.CreateFreeze(scopeCtx(allScopePrincipal(), guardFreezeSvc+"CreateFreeze"), &freezev1.CreateFreezeRequest{Freeze: f})
		assert.Equal(t, codes.InvalidArgument, status.Code(err), name)
	}
}
