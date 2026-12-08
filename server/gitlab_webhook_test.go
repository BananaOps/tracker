package server

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	catalogv1 "github.com/bananaops/tracker/generated/proto/catalog/v1alpha1"
	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	lockv1 "github.com/bananaops/tracker/generated/proto/lock/v1alpha1"
	"github.com/bananaops/tracker/internal/auth"
	"github.com/bananaops/tracker/internal/integrations"
	store "github.com/bananaops/tracker/internal/stores"
	"github.com/grpc-ecosystem/grpc-gateway/v2/runtime"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type gitlabEnv struct {
	lockEnv
	mux *runtime.ServeMux
	key []byte
	t0  time.Time
}

func newGitLabEnv(t *testing.T) gitlabEnv {
	db := scopeDB(t)
	s := newScopeServices(t, db)
	cfg, err := integrations.LoadConfig(func(k string) (string, bool) {
		v, ok := map[string]string{integrations.EnvGitLabSigningToken: "whsec_c2lnbmluZy1rZXktZm9yLXRlc3Rz"}[k]
		return v, ok
	})
	require.NoError(t, err)
	mux := runtime.NewServeMux()
	require.NoError(t, (&GitLabWebhook{
		Config: cfg, Events: s.events, Catalogs: s.catalogs,
		Deployments: store.NewDeploymentStoreFromCollection(db.Collection("integration_deployments")),
		Leases:      store.NewLeaseStoreFromCollection(db.Collection("leases")),
	}).Register(mux))
	return gitlabEnv{lockEnv{s, t}, mux, cfg.GitLabSigningKey, time.Now().Add(-time.Hour)}
}

// send delivers the status a deployment reached after some minutes.
func (x gitlabEnv) send(deployment int, status string, minutes int, key []byte) (int, map[string]string) {
	body := fmt.Sprintf(`{"object_kind":"deployment","status":%q,"status_changed_at":%q,"deployment_id":%d,"environment":"production","short_sha":"a1b2c3d4","commit_title":"Faster checkout","user":{"username":"alex"},"project":{"web_url":"https://gitlab.example.com/shop/web","path_with_namespace":"shop/web"}}`,
		status, x.t0.Add(time.Duration(minutes)*time.Minute).Format(time.RFC3339), deployment)
	ts := strconv.FormatInt(time.Now().Unix(), 10)
	r := httptest.NewRequest(http.MethodPost, GitLabWebhookPath, strings.NewReader(body))
	r.Header.Set(integrations.HeaderGitLabEvent, integrations.GitLabDeploymentHook)
	r.Header.Set(integrations.HeaderWebhookID, "1")
	r.Header.Set(integrations.HeaderWebhookTimestamp, ts)
	r.Header.Set(integrations.HeaderWebhookSignature, integrations.SignGitLab(key, "1", ts, []byte(body)))
	w := httptest.NewRecorder()
	x.mux.ServeHTTP(w, r)
	var answer map[string]string
	assert.NoError(x.t, json.Unmarshal(w.Body.Bytes(), &answer))
	return w.Code, answer
}

func (x gitlabEnv) record(deployment int, status string, minutes int) *eventv1.Event {
	x.t.Helper()
	code, answer := x.send(deployment, status, minutes, x.key)
	require.Equal(x.t, http.StatusOK, code, answer)
	e, err := x.eventStore.Get(context.Background(), map[string]interface{}{"metadata.id": answer["eventId"]})
	require.NoError(x.t, err)
	return e
}

func (x gitlabEnv) all() []*eventv1.Event {
	x.t.Helper()
	events, err := x.eventStore.List(context.Background(), auth.ScopeAll())
	require.NoError(x.t, err)
	return events
}

func TestGitLabDeploymentLifecycle(t *testing.T) {
	x := newGitLabEnv(t)
	for _, name := range []string{"checkout", "other"} {
		_, err := x.catalogs.CreateUpdateCatalog(catalogCtx("CreateUpdateCatalog"), &catalogv1.CreateUpdateCatalogRequest{
			Name: name, Owner: "o", Version: "1", Repository: map[string]string{"checkout": "git@gitlab.example.com:shop/web.git", "other": ""}[name],
		})
		require.NoError(t, err)
	}

	e := x.record(1, "running", 0)
	assert.Equal(t, "Deploy checkout a1b2c3d4 to production", e.Title)
	assert.Equal(t, eventv1.Status_start, e.Attributes.Status)
	assert.Equal(t, "alex", e.Attributes.Owner)
	assert.Equal(t, "gitlab:alex", e.Changelog[0].User)
	locks := x.locked("checkout")
	require.Len(t, locks, 1)
	assert.Equal(t, e.Metadata.Id, locks[0].EventId)

	e = x.record(1, "success", 5)
	assert.Equal(t, eventv1.Status_success, e.Attributes.Status)
	assert.Equal(t, 5*time.Minute, e.Attributes.EndDate.AsTime().Sub(e.Attributes.StartDate.AsTime()))
	assert.Empty(t, x.locked("checkout"))

	// Delivered twice, or late: nothing changes.
	for _, late := range []struct {
		status  string
		minutes int
	}{{"success", 5}, {"running", 0}, {"running", 9}} {
		code, answer := x.send(1, late.status, late.minutes, x.key)
		assert.Equal(t, http.StatusAccepted, code)
		assert.Equal(t, integrations.ReasonStale, answer["reason"])
	}
	x.record(2, "running", 10)
	assert.Len(t, x.all(), 2, "another deployment has its own event")
}

func TestGitLabCanceledDeploymentReleasesItsLock(t *testing.T) {
	x := newGitLabEnv(t)
	x.record(1, "blocked", 0)
	assert.Empty(t, x.locked("web"))
	x.record(1, "running", 1)
	require.Len(t, x.locked("web"), 1)
	e := x.record(1, "canceled", 2)
	assert.Equal(t, eventv1.Status_close, e.Attributes.Status)
	assert.Equal(t, "Deployment canceled", e.Changelog[len(e.Changelog)-1].Comment)
	assert.Empty(t, x.locked("web"))
}

func TestGitLabDeploymentOfALockedServiceIsRecorded(t *testing.T) {
	x := newGitLabEnv(t)
	_, err := x.locks.CreateLock(lockCtx("CreateLock"), &lockv1.CreateLockRequest{Service: "web", Environment: "production", Resource: "maintenance", Who: "sam"})
	require.NoError(t, err)
	created := x.record(1, "running", 0)
	x.record(2, "blocked", 0)
	updated := x.record(2, "running", 1)
	for _, e := range []*eventv1.Event{created, updated} {
		assert.Equal(t, eventv1.Status_start, e.Attributes.Status)
		assert.Equal(t, "Deployed although service web is already locked in production by sam (maintenance lock)", e.Changelog[len(e.Changelog)-1].Comment)
	}
	x.record(1, "success", 2)
	assert.Len(t, x.locked("web"), 1, "the lock of sam stays")
}

func TestGitLabConcurrentNotificationsMakeOneEvent(t *testing.T) {
	x := newGitLabEnv(t)
	var wg sync.WaitGroup
	for i := range 8 {
		wg.Go(func() { x.send(1, []string{"running", "success"}[i%2], i%2, x.key) })
	}
	wg.Wait()
	events := x.all()
	require.Len(t, events, 1)
	assert.Equal(t, eventv1.Status_success, events[0].Attributes.Status)
	assert.Empty(t, x.locked("web"))
}

func TestGitLabRefusedAndIgnoredNotifications(t *testing.T) {
	x := newGitLabEnv(t)
	code, _ := x.send(1, "running", 0, []byte("wrong"))
	assert.Equal(t, http.StatusUnauthorized, code)
	assert.Empty(t, x.all())

	e := x.record(1, "running", 0)
	_, err := x.events.DeleteEvents(eventCtx("DeleteEvents"), &eventv1.DeleteEventRequest{Id: e.Metadata.Id})
	require.NoError(t, err)
	code, answer := x.send(1, "success", 1, x.key)
	assert.Equal(t, http.StatusAccepted, code)
	assert.Equal(t, integrations.ReasonEventDeleted, answer["reason"])
	assert.Empty(t, x.all())
}
