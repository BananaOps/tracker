package server

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"time"

	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	"github.com/bananaops/tracker/internal/auth"
	"github.com/bananaops/tracker/internal/integrations"
	store "github.com/bananaops/tracker/internal/stores"
	"github.com/grpc-ecosystem/grpc-gateway/v2/runtime"
	"github.com/prometheus/client_golang/prometheus"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"
)

var integrationWebhooks = prometheus.NewCounterVec(
	prometheus.CounterOpts{
		Name: "tracker_integration_webhooks_total",
		Help: "Deployment webhooks received, by source and result",
	},
	[]string{"source", "result"},
)

func init() { prometheus.MustRegister(integrationWebhooks) }

const (
	// GitLabWebhookPath receives the "Deployment events" of GitLab.
	GitLabWebhookPath = "/api/v1alpha1/integrations/gitlab/webhook"

	webhookMaxBody = 1 << 20
	// webhookTimeout bounds the processing of a notification. The lease
	// outlives it, so that two notifications never overlap.
	webhookTimeout = 8 * time.Second
	webhookLease   = 30 * time.Second
)

// GitLabWebhook records the deployments GitLab announces: one event per
// deployment, created by its first notification and updated by the next ones.
type GitLabWebhook struct {
	Config      integrations.Config
	Events      *Event
	Catalogs    *Catalog
	Deployments *store.DeploymentStore
	Leases      *store.LeaseStore
}

// Register adds the endpoint. GitLab is authenticated by its signature, so the
// route asks for no permission.
func (h *GitLabWebhook) Register(mux *runtime.ServeMux) error {
	return mux.HandlePath(http.MethodPost, GitLabWebhookPath, func(w http.ResponseWriter, r *http.Request, _ map[string]string) {
		code, result, body, err := h.serve(w, r)
		integrationWebhooks.WithLabelValues(integrations.SourceGitLab, result).Inc()
		level := slog.LevelInfo
		switch {
		case code >= http.StatusInternalServerError:
			level = slog.LevelError
		case code >= http.StatusBadRequest:
			level = slog.LevelWarn
		}
		// Never logged: the body, a signature or a token.
		slog.Log(r.Context(), level, "gitlab webhook", "result", result, "response", body, "error", err)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(code)
		jsonResponse(w, body)
	})
}

func (h *GitLabWebhook) serve(w http.ResponseWriter, r *http.Request) (code int, result string, response map[string]string, err error) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, webhookMaxBody))
	if err != nil {
		return http.StatusRequestEntityTooLarge, "invalid", map[string]string{"error": "cannot read the request body"}, err
	}
	if len(h.Config.GitLabSigningKey) > 0 {
		err = integrations.VerifyGitLabSignature(h.Config.GitLabSigningKey, r.Header, body, time.Now(), h.Config.Tolerance)
	} else {
		err = integrations.VerifyGitLabSecretToken(h.Config.GitLabSecretToken, r.Header.Get(integrations.HeaderGitLabToken))
	}
	if err != nil {
		return http.StatusUnauthorized, "unauthorized", map[string]string{"error": "invalid signature"}, err
	}

	obs, err := integrations.ParseGitLab(r.Header.Get(integrations.HeaderGitLabEvent), body, h.Config)
	var id string
	if err == nil {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), webhookTimeout)
		defer cancel()
		id, err = h.record(ctx, obs)
	}
	var ignored *integrations.IgnoredError
	var invalid *integrations.InvalidError
	switch {
	case err == nil:
		return http.StatusOK, "recorded", map[string]string{"status": "recorded", "eventId": id}, nil
	case errors.As(err, &ignored):
		return http.StatusAccepted, "ignored", map[string]string{"status": "ignored", "reason": ignored.Reason}, nil
	case errors.As(err, &invalid):
		return http.StatusBadRequest, "invalid", map[string]string{"error": invalid.Reason}, nil
	}
	return http.StatusInternalServerError, "error", map[string]string{"error": "the deployment could not be recorded"}, err
}

// record applies one notification and returns the id of its event. The
// notifications of a deployment are handled one at a time, on any replica.
func (h *GitLabWebhook) record(ctx context.Context, obs integrations.Observation) (string, error) {
	lease := "deployment:" + obs.Key
	for {
		ok, err := h.Leases.Acquire(ctx, lease, webhookLease)
		if err != nil {
			return "", fmt.Errorf("acquire lease: %w", err)
		}
		if ok {
			break
		}
		select {
		case <-ctx.Done():
			return "", errors.New("another notification of this deployment is being recorded")
		case <-time.After(50 * time.Millisecond):
		}
	}
	defer func() {
		if err := h.Leases.Release(context.WithoutCancel(ctx), lease); err != nil {
			slog.Warn("gitlab webhook: lease not released", "key", obs.Key, "error", err)
		}
	}()

	known, err := h.Deployments.Get(ctx, obs.Key)
	if err != nil {
		return "", fmt.Errorf("read deployment: %w", err)
	}
	// Dates are stored with a precision of one millisecond.
	next := store.Deployment{Key: obs.Key, Rank: integrations.Rank(obs.Status), At: obs.At.Truncate(time.Millisecond)}

	// The service acts for the GitLab user, on every service.
	ctx = auth.WithActor(auth.WithPrincipal(withObservedDeployment(ctx), auth.Principal{
		Kind:        auth.KindIntegration,
		Username:    integrations.SourceGitLab,
		Permissions: auth.NewPermissionSet(auth.PermEventRead, auth.PermEventWrite, auth.PermCatalogRead),
		Scope:       auth.ScopeAll(),
	}), obs.User)

	if known == nil {
		next.EventID, err = h.create(ctx, obs)
	} else {
		// GitLab may deliver twice, or in any order. A deployment never goes
		// back from finished to running.
		if next.Rank < known.Rank || next.At.Before(known.At) || (next.At.Equal(known.At) && next.Rank == known.Rank) {
			return "", &integrations.IgnoredError{Reason: integrations.ReasonStale}
		}
		next.EventID = known.EventID
		err = h.update(ctx, known.EventID, obs)
	}
	if err != nil {
		return "", err
	}
	if err := h.Deployments.Save(ctx, next); err != nil {
		return "", fmt.Errorf("save deployment: %w", err)
	}
	if obs.Comment != "" {
		if _, err := h.Events.AddChangelogEntry(rpcContext(ctx, eventv1.EventService_AddChangelogEntry_FullMethodName), &eventv1.AddChangelogEntryRequest{
			Id: next.EventID, Entry: &eventv1.ChangelogEntry{ChangeType: eventv1.ChangeType_commented, Comment: obs.Comment},
		}); err != nil {
			slog.Warn("gitlab webhook: comment not saved", "event_id", next.EventID, "error", err)
		}
	}
	return next.EventID, nil
}

func (h *GitLabWebhook) create(ctx context.Context, obs integrations.Observation) (string, error) {
	service, err := h.service(ctx, obs.Service)
	if err != nil {
		return "", err
	}
	a := &eventv1.EventAttributes{
		Message:     obs.Message,
		Source:      obs.Source,
		Type:        eventv1.Type_deployment,
		Priority:    eventv1.Priority_P3,
		Environment: obs.Environment,
		Owner:       obs.Owner,
		Service:     service,
		Status:      obs.Status,
		StartDate:   timestamppb.New(obs.At),
	}
	if obs.Terminal {
		a.EndDate = timestamppb.New(obs.At)
	}
	r, err := h.Events.CreateEvent(rpcContext(ctx, eventv1.EventService_CreateEvent_FullMethodName), &eventv1.CreateEventRequest{Title: obs.Title(service), Attributes: a})
	if err != nil {
		return "", fmt.Errorf("create event: %w", err)
	}
	return r.GetEvent().GetMetadata().GetId(), nil
}

// update changes the status and the end of the event, and keeps what people
// edited.
func (h *GitLabWebhook) update(ctx context.Context, id string, obs integrations.Observation) error {
	r, err := h.Events.GetEvent(rpcContext(ctx, eventv1.EventService_GetEvent_FullMethodName), &eventv1.GetEventRequest{Id: id})
	if status.Code(err) == codes.NotFound {
		return &integrations.IgnoredError{Reason: integrations.ReasonEventDeleted}
	}
	if err != nil {
		return fmt.Errorf("read event: %w", err)
	}
	e := r.GetEvent()
	a := proto.Clone(e.GetAttributes()).(*eventv1.EventAttributes)
	a.Status = obs.Status
	if obs.Terminal {
		a.EndDate = timestamppb.New(obs.At)
	}
	if _, err := h.Events.UpdateEvent(rpcContext(ctx, eventv1.EventService_UpdateEvent_FullMethodName), &eventv1.UpdateEventRequest{
		Id: id, Title: e.GetTitle(), Attributes: a, Links: e.GetLinks(),
	}); err != nil {
		return fmt.Errorf("update event: %w", err)
	}
	return nil
}

// service names the catalog entry of a repository. A repository holding
// several services, or none, falls back to the name of the project.
func (h *GitLabWebhook) service(ctx context.Context, hint integrations.ServiceHint) (string, error) {
	entries, err := h.Catalogs.store.List(ctx, auth.ScopeAll())
	if err != nil {
		return "", fmt.Errorf("list catalog: %w", err)
	}
	var found []string
	for _, entry := range entries {
		repository := integrations.NormalizeRepoURL(entry.GetRepository())
		for _, url := range hint.RepositoryURLs {
			if repository != "" && repository == url {
				found = append(found, entry.GetName())
				break
			}
		}
	}
	if len(found) == 1 {
		return found[0], nil
	}
	return hint.Name, nil
}
