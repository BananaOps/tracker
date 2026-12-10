package server

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	freezev1 "github.com/bananaops/tracker/generated/proto/freeze/v1alpha1"
	"github.com/bananaops/tracker/internal/auth/authz"
	store "github.com/bananaops/tracker/internal/stores"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// Freeze implements the FreezeService.
type Freeze struct {
	freezev1.UnimplementedFreezeServiceServer
	store *store.FreezeStore
}

// NewFreeze returns the freeze service.
func NewFreeze() *Freeze { return &Freeze{store: store.NewFreezeStore()} }

func freezeToProto(f store.Freeze) *freezev1.Freeze {
	out := &freezev1.Freeze{
		Id: f.ID, Title: f.Title, Description: f.Description, Strict: f.Strict,
		Environments: f.Environments, Services: f.Services,
		StartsAt: timestamppb.New(f.StartsAt), EndsAt: timestamppb.New(f.EndsAt), CreatedBy: f.CreatedBy,
		RepeatWeeks: uint32(f.RepeatWeeks), TimeZone: f.TimeZone, // #nosec G115 -- 0 to 4
	}
	if f.RepeatUntil != nil {
		out.RepeatUntil = timestamppb.New(*f.RepeatUntil)
	}
	if start, end, ok := f.Next(time.Now()); ok {
		out.NextStartsAt, out.NextEndsAt = timestamppb.New(start), timestamppb.New(end)
	}
	return out
}

// requireFreezeScope refuses a caller limited to some services a freeze that
// reaches others. A freeze without services concerns them all.
func requireFreezeScope(ctx context.Context, services []string) error {
	if len(services) == 0 {
		return authz.RequireService(ctx, "")
	}
	return authz.RequireService(ctx, services...)
}

// freezeFromProto checks a freeze sent by a client.
func freezeFromProto(f *freezev1.Freeze) (store.Freeze, error) {
	out := store.Freeze{
		Title: strings.TrimSpace(f.GetTitle()), Description: f.GetDescription(), Strict: f.GetStrict(),
		Services: f.GetServices(), StartsAt: f.GetStartsAt().AsTime(), EndsAt: f.GetEndsAt().AsTime(),
	}
	if out.Title == "" {
		return out, status.Error(codes.InvalidArgument, "title is required")
	}
	if !out.EndsAt.After(out.StartsAt) {
		return out, status.Error(codes.InvalidArgument, "the freeze must end after it starts")
	}
	if out.RepeatWeeks = int(f.GetRepeatWeeks()); out.RepeatWeeks > 0 {
		// Each period ends before the next one starts.
		if out.EndsAt.Sub(out.StartsAt) >= time.Duration(out.RepeatWeeks)*7*24*time.Hour {
			return out, status.Error(codes.InvalidArgument, "a repeated freeze must end before it comes back")
		}
		if f.GetRepeatUntil() != nil {
			until := f.GetRepeatUntil().AsTime()
			if until.Before(out.StartsAt) {
				return out, status.Error(codes.InvalidArgument, "the repetition ends before the freeze starts")
			}
			out.RepeatUntil = &until
		}
		if _, err := time.LoadLocation(f.GetTimeZone()); err != nil {
			return out, status.Errorf(codes.InvalidArgument, "unknown time zone %q", f.GetTimeZone())
		}
		out.TimeZone = f.GetTimeZone()
	}
	if slices.Contains(out.Services, "") {
		return out, status.Error(codes.InvalidArgument, "a service name is empty")
	}
	for _, name := range f.GetEnvironments() {
		known := ""
		for value, number := range eventv1.Environment_value {
			if number != 0 && strings.EqualFold(value, name) {
				known = value
			}
		}
		if known == "" {
			return out, status.Errorf(codes.InvalidArgument, "unknown environment %q", name)
		}
		out.Environments = append(out.Environments, known)
	}
	return out, nil
}

func (s *Freeze) CreateFreeze(ctx context.Context, i *freezev1.CreateFreezeRequest) (*freezev1.CreateFreezeResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}
	ctx, cancel := writeContext(ctx)
	defer cancel()
	f, err := freezeFromProto(i.GetFreeze())
	if err != nil {
		return nil, err
	}
	if err := requireFreezeScope(ctx, f.Services); err != nil {
		return nil, err
	}
	f.CreatedBy = author(ctx, i.GetFreeze().GetCreatedBy())
	if f, err = s.store.Save(ctx, f); err != nil {
		return nil, fmt.Errorf("save freeze: %w", err)
	}
	return &freezev1.CreateFreezeResponse{Freeze: freezeToProto(f)}, nil
}

func (s *Freeze) UpdateFreeze(ctx context.Context, i *freezev1.UpdateFreezeRequest) (*freezev1.UpdateFreezeResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}
	ctx, cancel := writeContext(ctx)
	defer cancel()
	current, err := s.inScope(ctx, i.GetId())
	if err != nil {
		return nil, err
	}
	f, err := freezeFromProto(i.GetFreeze())
	if err != nil {
		return nil, err
	}
	if err := requireFreezeScope(ctx, f.Services); err != nil {
		return nil, err
	}
	f.ID, f.CreatedBy = current.ID, current.CreatedBy
	if f, err = s.store.Save(ctx, f); err != nil {
		return nil, fmt.Errorf("save freeze: %w", err)
	}
	return &freezev1.UpdateFreezeResponse{Freeze: freezeToProto(f)}, nil
}

func (s *Freeze) DeleteFreeze(ctx context.Context, i *freezev1.DeleteFreezeRequest) (*freezev1.DeleteFreezeResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}
	ctx, cancel := writeContext(ctx)
	defer cancel()
	f, err := s.inScope(ctx, i.GetId())
	if err != nil {
		return nil, err
	}
	if err := s.store.Delete(ctx, f.ID); err != nil {
		return nil, fmt.Errorf("delete freeze: %w", err)
	}
	return &freezev1.DeleteFreezeResponse{}, nil
}

// inScope returns a freeze the caller may change.
func (s *Freeze) inScope(ctx context.Context, id string) (store.Freeze, error) {
	f, err := s.store.Get(ctx, id)
	if err != nil {
		return f, lookupError(err, "no freeze found in tracker for id %s", id)
	}
	return f, requireFreezeScope(ctx, f.Services)
}

// ListFreezes returns the freezes that concern the services of the caller.
func (s *Freeze) ListFreezes(ctx context.Context, i *freezev1.ListFreezesRequest) (*freezev1.ListFreezesResponse, error) {
	if err := authz.Authorize(ctx); err != nil {
		return nil, err
	}
	if err := validate(i); err != nil {
		return nil, err
	}
	freezes, err := s.store.List(ctx)
	if err != nil {
		return nil, fmt.Errorf("list freezes: %w", err)
	}
	scope := authz.ScopeFromContext(ctx)
	out := &freezev1.ListFreezesResponse{}
	for _, f := range freezes {
		if len(f.Services) == 0 || slices.ContainsFunc(f.Services, scope.Allows) {
			out.Freezes = append(out.Freezes, freezeToProto(f))
		}
	}
	return out, nil
}

// checkFreeze is asked before a deployment or an operation starts. It returns
// the comment to write in the history when a freeze is in force. A strict one
// refuses the start, unless a justification is given or the deployment already
// happens elsewhere.
func (e *Event) checkFreeze(ctx context.Context, a *eventv1.EventAttributes, justification string) (string, error) {
	freezes, err := e.freezes.Active(ctx, time.Now())
	if err != nil {
		return "", fmt.Errorf("cannot check the freezes: %w", err)
	}
	var found *store.Freeze
	for i, f := range freezes {
		if f.Covers(a.GetService(), a.GetEnvironment().String()) && (found == nil || f.Strict && !found.Strict) {
			found = &freezes[i]
		}
	}
	if found == nil {
		return "", nil
	}
	justification = strings.TrimSpace(justification)
	if found.Strict && justification == "" && ctx.Value(observedKey{}) == nil {
		return "", status.Errorf(codes.FailedPrecondition, "service %s is frozen in %s until %s by the freeze %q. A justification is required",
			a.GetService(), a.GetEnvironment(), found.EndsAt.UTC().Format("2006-01-02 15:04 MST"), found.Title)
	}
	comment := fmt.Sprintf("Started during the freeze %q", found.Title)
	if justification != "" {
		comment += ": " + justification
	}
	return comment, nil
}
