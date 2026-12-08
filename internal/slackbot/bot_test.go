package slackbot_test

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	"github.com/bananaops/tracker/internal/auth"
	"github.com/bananaops/tracker/internal/config"
	"github.com/bananaops/tracker/internal/slackbot"
	store "github.com/bananaops/tracker/internal/stores"
	"github.com/bananaops/tracker/server"
	"github.com/grpc-ecosystem/grpc-gateway/v2/runtime"
	"github.com/slack-go/slack"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const secret = "signing-secret"

type apiCall struct {
	method string
	form   url.Values
}

// fakeSlack records the calls made to the Slack API.
type fakeSlack struct {
	mu    sync.Mutex
	calls []apiCall
	// answers replaces the answer of a method, by "method" or "method name".
	answers map[string]string
}

func (f *fakeSlack) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	method := strings.TrimPrefix(r.URL.Path, "/")
	form := url.Values{}
	if strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
		var raw json.RawMessage
		_ = json.NewDecoder(r.Body).Decode(&raw)
		form.Set("json", string(raw))
	} else {
		_ = r.ParseForm()
		form = r.PostForm
	}
	f.mu.Lock()
	f.calls = append(f.calls, apiCall{method, form})
	n := len(f.calls)
	answer, ok := f.answers[strings.TrimSpace(method+" "+form.Get("name"))]
	f.mu.Unlock()
	w.Header().Set("Content-Type", "application/json")
	if ok {
		_, _ = w.Write([]byte(answer))
		return
	}
	_, _ = fmt.Fprintf(w, `{"ok":true,"channel":"C0123456789","ts":"1700000000.%06d","view":{}}`, n)
}

func (f *fakeSlack) take(method string) []url.Values {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []url.Values
	for _, c := range f.calls {
		if c.method == method {
			out = append(out, c.form)
		}
	}
	return out
}

func (f *fakeSlack) reset() {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = nil
}

type fixture struct {
	t      *testing.T
	bot    *slackbot.Bot
	slack  *fakeSlack
	mux    *runtime.ServeMux
	events *server.Event
}

// newFixture runs the bot on the real services, with a fake Slack.
func newFixture(t *testing.T) *fixture {
	t.Helper()
	uri := os.Getenv("MONGO_TEST_URI")
	if uri == "" {
		t.Skip("MONGO_TEST_URI not set")
	}
	u, err := url.Parse(uri)
	require.NoError(t, err)
	config.ConfigDatabase.Host = u.Hostname()
	config.ConfigDatabase.Name = "tracker_test_slackbot"
	config.ConfigDatabase.Port = u.Port()
	events, catalogs := server.NewEvent(), server.NewCatalog()
	require.Equal(t, "tracker_test_slackbot", server.GetDatabaseConnection().Name())
	t.Cleanup(func() { _ = server.GetDatabaseConnection().Drop(context.Background()) })

	fake := &fakeSlack{}
	srv := httptest.NewServer(fake)
	t.Cleanup(srv.Close)
	cfg := slackbot.Config{
		BotToken: "xoxb-test", SigningSecret: secret, Location: time.UTC,
		Channels: map[eventv1.Type]string{eventv1.Type_deployment: "deployments", eventv1.Type_drift: "drifts"},
	}
	bot := slackbot.New(cfg, events, catalogs, store.NewLeaseStore(), server.RPCContext, slack.OptionAPIURL(srv.URL+"/"))
	events.OnUpdate = bot.EventUpdated
	mux := runtime.NewServeMux()
	require.NoError(t, bot.Register(mux))
	return &fixture{t, bot, fake, mux, events}
}

func send(mux http.Handler, path, key string, form url.Values) *httptest.ResponseRecorder {
	body := form.Encode()
	ts := strconv.FormatInt(time.Now().Unix(), 10)
	mac := hmac.New(sha256.New, []byte(key))
	_, _ = mac.Write([]byte("v0:" + ts + ":" + body))
	r := httptest.NewRequest(http.MethodPost, "/slack/"+path, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	r.Header.Set("X-Slack-Request-Timestamp", ts)
	r.Header.Set("X-Slack-Signature", "v0="+hex.EncodeToString(mac.Sum(nil)))
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, r)
	return w
}

func (f *fixture) interact(payload map[string]any) string {
	f.t.Helper()
	payload["user"] = map[string]any{"id": "U0123456789", "name": "sam"}
	raw, err := json.Marshal(payload)
	require.NoError(f.t, err)
	w := send(f.mux, "interactive_api_endpoint", secret, url.Values{"payload": {string(raw)}})
	require.Equal(f.t, http.StatusOK, w.Code)
	f.bot.Wait()
	return w.Body.String()
}

func (f *fixture) submit(callback string, meta map[string]any, fields map[string]any) string {
	f.t.Helper()
	raw, err := json.Marshal(meta)
	require.NoError(f.t, err)
	state := map[string]any{}
	for block, value := range fields {
		state[block] = map[string]any{"value": value}
	}
	return f.interact(map[string]any{"type": "view_submission", "view": map[string]any{
		"callback_id": callback, "private_metadata": string(raw), "state": map[string]any{"values": state},
	}})
}

func (f *fixture) click(ts string, action map[string]any) {
	f.t.Helper()
	f.interact(map[string]any{
		"type": "block_actions", "trigger_id": "trigger", "channel": map[string]any{"id": "C0123456789"},
		"message": map[string]any{"ts": ts}, "actions": []any{action},
	})
}

func admin() context.Context {
	return auth.WithPrincipal(context.Background(), auth.Principal{Kind: auth.KindUser, Permissions: auth.NewPermissionSet(auth.PermEventRead, auth.PermEventWrite), Scope: auth.ScopeAll()})
}

func (f *fixture) create(title, slackID string, t eventv1.Type, env eventv1.Environment) *eventv1.Event {
	f.t.Helper()
	r, err := f.events.CreateEvent(server.RPCContext(admin(), eventv1.EventService_CreateEvent_FullMethodName), &eventv1.CreateEventRequest{
		Title: title, SlackId: slackID,
		Attributes: &eventv1.EventAttributes{
			Type: t, Service: "checkout", Environment: env, Status: eventv1.Status_planned, Owner: "alex", Priority: eventv1.Priority_P2,
			StartDate: timestamppb.Now(), StakeHolders: []string{"typed by hand"},
		},
		Links: &eventv1.EventLinks{Ticket: "PROJ-12"},
	})
	require.NoError(f.t, err)
	return r.Event
}

func (f *fixture) get(id string) *eventv1.Event {
	f.t.Helper()
	r, err := f.events.GetEvent(server.RPCContext(admin(), eventv1.EventService_GetEvent_FullMethodName), &eventv1.GetEventRequest{Id: id})
	require.NoError(f.t, err)
	return r.Event
}

func TestUnsignedRequestIsRefused(t *testing.T) {
	bot := slackbot.New(slackbot.Config{BotToken: "x", SigningSecret: secret, Location: time.UTC}, nil, nil, nil, server.RPCContext)
	mux := runtime.NewServeMux()
	require.NoError(t, bot.Register(mux))
	for _, path := range []string{"command", "interactive_api_endpoint", "option-load-endpoint"} {
		require.Equal(t, http.StatusUnauthorized, send(mux, path, "wrong", url.Values{"command": {"/today"}}).Code)
	}
}

func TestCommandsOpenAForm(t *testing.T) {
	f := newFixture(t)
	for _, command := range []string{"/deployment", "/operation", "/drift", "/incident", "/rpa_usage"} {
		f.slack.reset()
		w := send(f.mux, "command", secret, url.Values{"command": {command}, "trigger_id": {"trigger"}})
		require.Equal(t, http.StatusOK, w.Code)
		require.Empty(t, w.Body.String(), command)
		views := f.slack.take("views.open")
		require.Len(t, views, 1, command)
		require.NotContains(t, views[0].Get("json"), `"initial_value":""`)
	}
}

func TestCreatePostsAndLinksTheMessage(t *testing.T) {
	f := newFixture(t)
	body := f.submit("event-create", map[string]any{"type": 1}, map[string]any{
		"title":       map[string]any{"value": "Release <!channel>"},
		"project":     map[string]any{"value": "checkout"},
		"environment": map[string]any{"selected_option": map[string]any{"value": "production"}},
		"priority":    map[string]any{"selected_option": map[string]any{"value": "P2"}},
		"start":       map[string]any{"selected_date_time": time.Now().Unix()},
	})
	require.Empty(t, body)
	posts := f.slack.take("chat.postMessage")
	require.Len(t, posts, 1)
	require.Equal(t, "deployments", posts[0].Get("channel"))
	require.NotContains(t, posts[0].Get("blocks"), "<!channel>")
	require.NotContains(t, posts[0].Get("text"), "<!channel>")

	e := f.get("C0123456789-1700000000.000001")
	require.Equal(t, "slack", e.Attributes.Source)
	require.Equal(t, "sam", e.Attributes.Owner)
	require.Equal(t, "checkout", e.Attributes.Service)
	require.Equal(t, eventv1.Status_planned, e.Attributes.Status)
	require.Equal(t, time.Hour, e.Attributes.EndDate.AsTime().Sub(e.Attributes.StartDate.AsTime()))
}

func TestInvalidDatesKeepTheFormOpen(t *testing.T) {
	f := newFixture(t)
	body := f.submit("event-create", map[string]any{"type": 1}, map[string]any{
		"title": map[string]any{"value": "Release"},
		"start": map[string]any{"selected_date_time": 2000},
		"end":   map[string]any{"selected_date_time": 1000},
	})
	require.Contains(t, body, "end date is before")
	require.Empty(t, f.slack.take("chat.postMessage"))
}

func TestStatusChangeKeepsTheEvent(t *testing.T) {
	f := newFixture(t)
	// The message comes from tracker-slack: no event id in it, and a Slack id
	// made of the timestamp alone.
	e := f.create("Upgrade", "1690000000.000100", eventv1.Type_deployment, eventv1.Environment_mco)
	f.click("1690000000.000100", map[string]any{"action_id": "action", "block_id": "x1", "selected_option": map[string]any{"value": "done"}})

	got := f.get(e.Metadata.Id)
	require.Equal(t, eventv1.Status_success, got.Attributes.Status)
	require.Equal(t, eventv1.Environment_mco, got.Attributes.Environment)
	require.Equal(t, "alex", got.Attributes.Owner)
	require.Equal(t, "PROJ-12", got.Links.Ticket)
	require.Equal(t, "1690000000.000100", got.Metadata.SlackId)
	require.Len(t, got.Changelog, 2)
	require.Equal(t, eventv1.ChangeType_status_changed, got.Changelog[1].ChangeType)
	require.Equal(t, "sam", got.Changelog[1].User)
	require.Len(t, f.slack.take("reactions.add"), 1)
}

func TestReactionOfSomeoneElseDoesNotBlockTheUpdate(t *testing.T) {
	f := newFixture(t)
	e := f.create("Upgrade", "", eventv1.Type_deployment, eventv1.Environment_production)
	// Someone put tada and x; the bot had put ok.
	f.slack.answers = map[string]string{
		"reactions.get":      `{"ok":true,"type":"message","message":{"reactions":[{"name":"tada","count":1},{"name":"x","count":1},{"name":"ok","count":1}]}}`,
		"reactions.remove x": `{"ok":false,"error":"no_reaction"}`,
	}
	f.click("1.2", map[string]any{"action_id": "action", "block_id": "status:" + e.Metadata.Id, "selected_option": map[string]any{"value": "done"}})

	var removed []string
	for _, call := range f.slack.take("reactions.remove") {
		removed = append(removed, call.Get("name"))
	}
	require.Equal(t, []string{"x", "ok"}, removed)
	added := f.slack.take("reactions.add")
	require.Len(t, added, 1)
	require.Equal(t, "white_check_mark", added[0].Get("name"))
}

func TestStartingALockedServiceTellsWhichEventHoldsIt(t *testing.T) {
	f := newFixture(t)
	first := f.create("Release 2.4", "", eventv1.Type_deployment, eventv1.Environment_production)
	second := f.create("Hotfix", "", eventv1.Type_deployment, eventv1.Environment_production)
	start := func(e *eventv1.Event) {
		f.click("1.2", map[string]any{"action_id": "action", "block_id": "status:" + e.Metadata.Id, "selected_option": map[string]any{"value": "in_progress"}})
	}
	start(first)
	require.Equal(t, eventv1.Status_in_progress, f.get(first.Metadata.Id).Attributes.Status)
	f.slack.reset()

	start(second)
	require.Equal(t, eventv1.Status_planned, f.get(second.Metadata.Id).Attributes.Status)
	told := f.slack.take("chat.postEphemeral")
	require.Len(t, told, 1)
	require.Contains(t, told[0].Get("text"), `already locked in production by the event "Release 2.4"`)
	require.Empty(t, f.slack.take("reactions.add"))
}

func TestStrictFreezeAsksForAJustification(t *testing.T) {
	f := newFixture(t)
	e := f.create("Hotfix", "C0123456789-1700000000.000300", eventv1.Type_deployment, eventv1.Environment_production)
	_, err := store.NewFreezeStore().Save(context.Background(), store.Freeze{Title: "Holidays", Strict: true, StartsAt: time.Now().Add(-time.Hour), EndsAt: time.Now().Add(time.Hour)})
	require.NoError(t, err)

	f.click("1700000000.000300", map[string]any{"action_id": "action", "block_id": "status:" + e.Metadata.Id, "selected_option": map[string]any{"value": "in_progress"}})
	require.Equal(t, eventv1.Status_planned, f.get(e.Metadata.Id).Attributes.Status)
	views := f.slack.take("views.open")
	require.Len(t, views, 1)
	require.Contains(t, views[0].Get("json"), "Holidays")
	require.Empty(t, f.slack.take("chat.postMessage"))

	body := f.submit("event-justify", map[string]any{"event_id": e.Metadata.Id, "channel": "C0123456789", "ts": "1700000000.000300", "step": "in_progress"},
		map[string]any{"title": map[string]any{"value": "payment outage"}})
	require.Empty(t, body)
	got := f.get(e.Metadata.Id)
	require.Equal(t, eventv1.Status_in_progress, got.Attributes.Status)
	require.Contains(t, f.slack.take("chat.postMessage")[0].Get("text"), "despite a freeze (payment outage)")
}

func TestApproveAndPauseOnlyLeaveATrace(t *testing.T) {
	f := newFixture(t)
	e := f.create("Upgrade", "", eventv1.Type_deployment, eventv1.Environment_production)
	f.click("1.2", map[string]any{"action_id": "action-approvers", "block_id": "b", "value": e.Metadata.Id})
	f.click("1.2", map[string]any{"action_id": "action", "block_id": "status:" + e.Metadata.Id, "selected_option": map[string]any{"value": "pause"}})

	got := f.get(e.Metadata.Id)
	require.Equal(t, eventv1.Status_planned, got.Attributes.Status)
	require.Len(t, got.Changelog, 3)
	require.Equal(t, eventv1.ChangeType_approved, got.Changelog[1].ChangeType)
	require.Equal(t, eventv1.ChangeType_commented, got.Changelog[2].ChangeType)
}

func TestEditKeepsWhatTheFormDoesNotShow(t *testing.T) {
	f := newFixture(t)
	e := f.create("Config drift", "1690000000.000200", eventv1.Type_drift, eventv1.Environment_TNR)
	f.click("1690000000.000200", map[string]any{"action_id": "drift-action-edit", "block_id": "b", "value": "click_me_123"})
	views := f.slack.take("views.open")
	require.Len(t, views, 1)
	require.Contains(t, views[0].Get("json"), e.Metadata.Id)

	body := f.submit("event-edit", map[string]any{"type": 3, "event_id": e.Metadata.Id, "channel": "C0123456789", "ts": "1690000000.000200"}, map[string]any{
		"title":        map[string]any{"value": "Config drift, explained"},
		"stakeholders": map[string]any{"selected_users": []string{"U9876543210"}},
		"ticket":       map[string]any{"value": nil},
	})
	require.Empty(t, body)
	got := f.get(e.Metadata.Id)
	require.Equal(t, "Config drift, explained", got.Title)
	require.Equal(t, eventv1.Type_drift, got.Attributes.Type)
	require.Equal(t, eventv1.Environment_TNR, got.Attributes.Environment)
	require.Equal(t, eventv1.Status_planned, got.Attributes.Status)
	require.Equal(t, []string{"typed by hand", "U9876543210"}, got.Attributes.StakeHolders)
	require.Equal(t, "PROJ-12", got.Links.Ticket)
	updates := f.slack.take("chat.update")
	require.Len(t, updates, 1)
	require.Equal(t, "1690000000.000200", updates[0].Get("ts"))
}

func TestMessageFollowsAChangeMadeElsewhere(t *testing.T) {
	f := newFixture(t)
	e := f.create("Upgrade", "C0123456789-1700000000.000100", eventv1.Type_deployment, eventv1.Environment_production)
	save := func(status eventv1.Status, title string) {
		e.Attributes.Status = status
		_, err := f.events.UpdateEvent(server.RPCContext(auth.WithActor(admin(), "alex"), eventv1.EventService_UpdateEvent_FullMethodName), &eventv1.UpdateEventRequest{Id: e.Metadata.Id, Title: title, Attributes: e.Attributes})
		require.NoError(t, err)
		f.bot.Wait()
	}
	save(eventv1.Status_in_progress, "Upgrade")
	updates := f.slack.take("chat.update")
	require.Len(t, updates, 1)
	require.Equal(t, "1700000000.000100", updates[0].Get("ts"))
	require.Contains(t, updates[0].Get("blocks"), "In progress")
	posts := f.slack.take("chat.postMessage")
	require.Len(t, posts, 1)
	require.Equal(t, "🔄 In progress by alex", posts[0].Get("text"))
	require.Equal(t, "arrows_counterclockwise", f.slack.take("reactions.add")[0].Get("name"))

	// Another edit refreshes the message and says nothing in the thread.
	save(eventv1.Status_in_progress, "Upgrade to 2.0")
	require.Len(t, f.slack.take("chat.update"), 2)
	require.Len(t, f.slack.take("chat.postMessage"), 1)
}

func TestStatusChosenInSlackIsToldOnce(t *testing.T) {
	f := newFixture(t)
	e := f.create("Upgrade", "C0123456789-1700000000.000200", eventv1.Type_deployment, eventv1.Environment_production)
	f.click("1700000000.000200", map[string]any{"action_id": "action", "block_id": "status:" + e.Metadata.Id, "selected_option": map[string]any{"value": "done"}})
	require.Len(t, f.slack.take("chat.postMessage"), 1)
	require.Len(t, f.slack.take("reactions.add"), 1)
	require.Len(t, f.slack.take("chat.update"), 1)
}

func TestConcurrentSyncsPostOnce(t *testing.T) {
	f := newFixture(t)
	e := f.create("From the API", "", eventv1.Type_deployment, eventv1.Environment_production)
	f.create("No channel", "", eventv1.Type_incident, eventv1.Environment_production)
	var wg sync.WaitGroup
	for range 8 {
		wg.Go(func() { f.bot.Sync(context.Background()) })
	}
	wg.Wait()
	require.Len(t, f.slack.take("chat.postMessage"), 1)
	require.NotEmpty(t, f.get(e.Metadata.Id).Metadata.SlackId)
}

func TestTodayAnswersInTheChannel(t *testing.T) {
	f := newFixture(t)
	f.create("Upgrade", "", eventv1.Type_deployment, eventv1.Environment_production)
	w := send(f.mux, "command", secret, url.Values{"command": {"/today"}})
	require.Contains(t, w.Body.String(), "in_channel")
	require.Contains(t, w.Body.String(), "Upgrade")
}

func TestLoadConfig(t *testing.T) {
	load := func(env map[string]string) (slackbot.Config, error) {
		return slackbot.LoadConfig(func(k string) (string, bool) { v, ok := env[k]; return v, ok })
	}
	cfg, err := load(nil)
	require.NoError(t, err)
	require.False(t, cfg.Enabled())

	_, err = load(map[string]string{"SLACK_BOT_TOKEN": "x"})
	require.Error(t, err)

	base := map[string]string{"SLACK_BOT_TOKEN": "x", "SLACK_SIGNING_SECRET": "y", "TRACKER_TIMEZONE": "Europe/Paris", "TRACKER_DRIFT_CHANNEL": "drifts"}
	cfg, err = load(base)
	require.NoError(t, err)
	require.True(t, cfg.Enabled())
	require.Equal(t, "Europe/Paris", cfg.Location.String())
	require.Equal(t, map[eventv1.Type]string{eventv1.Type_drift: "drifts"}, cfg.Channels)

	base["TRACKER_TIMEZONE"] = "Mars/Olympus"
	_, err = load(base)
	require.Error(t, err)
}
