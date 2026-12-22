# Tracker MCP server

## Introduction

Tracker exposes an [MCP (Model Context Protocol)](https://modelcontextprotocol.io/) server directly in its HTTP server, at `/mcp`. AI assistants (Claude Code, Claude Desktop, Cursor, Kiro, etc.) can query events, the catalog and locks in natural language, **with nothing to install**: point the client at the Tracker URL.

The tools read events, the catalog, locks and freezes; they create events and move them forward, and they set or release locks. An agent can follow a deployment from end to end. All of them respect Tracker authentication: permissions, team service scope and anonymous access apply exactly as on the REST API.

## Use cases

### For developers
- "What deployments happened in production today?"
- "Show me last week's P1 incidents"
- "What version of the user-api service is in the catalog?"

### For DevOps
- "Are there any active locks in production?"
- "List the open drifts on the payment-api service"
- "Which deployments failed this week?"
- "Lock payment-api in production for 2 hours"
- "The deployment is finished, set the event to success"
- "Is there a freeze this week?"

### For managers
- "Summarize this month's deployment activity"
- "Which services had the most incidents?"

## Architecture

```
MCP client (Claude Code, Cursor, Kiro…)
        │  Streamable HTTP, POST /mcp
        │  Authorization: Bearer trk_…
        ▼
Tracker :8080 ── auth.HTTPMiddleware (API key, session, anonymous)
        │
        ▼
server/mcp.go ── MCP tools
        │  in-process calls, under the RPC name
        ▼
Event / Catalog / Lock services ── authz (permissions + scope)
        │
        ▼
     MongoDB
```

- **Streamable HTTP** transport in *stateless* mode: each MCP request is handled with the context of its own HTTP request, so with the caller's identity at that moment (a revoked key or a changed scope applies to the next request).
- The tools call the gRPC services in memory, without going through the network, under the name of the matching RPC (`ListEvents`, `GetLock`…). No authorization rule is specific to MCP.

## Enabling

The endpoint is enabled by default.

| Variable | Default | Description |
|----------|---------|-------------|
| `MCP_ENABLED` | `true` | Serves the MCP endpoint at `/mcp`. `false` disables it. |

It is served on the Tracker HTTP port (8080), behind the same reverse proxy as the interface and the API.

## Authentication

The client sends its credentials in an HTTP header, as for the REST API:

```
Authorization: Bearer trk_...
X-Api-Key: trk_...
```

| Caller | What it sees |
|--------|--------------|
| Team API key | The team's permissions and scope (read again on every request) |
| Global API key | Everything |
| No credentials | The permissions in `AUTH_ANONYMOUS_PERMISSIONS`, with no scope restriction |
| Invalid or expired credentials | HTTP 401 before any MCP exchange |

Recommendations:

- Create an **API key dedicated** to MCP use, attached to a team whose permissions are limited to `event:read`, `catalog:read` and `lock:read`, plus `event:write` if the assistant must create events. See [Authentication](./AUTHENTICATION.md#api-keys).
- Events created with an API key are owned by `apikey:<prefix>` (the user's name for a session), unless `owner` is given.
- For a team key to really isolate the team's data, restrict anonymous access (`AUTH_ANONYMOUS_PERMISSIONS=`). Otherwise a client without a key sees everything the anonymous user sees. As long as `AUTH_ANONYMOUS_PERMISSIONS` is not set, the anonymous user keeps the transitional permissions, write included: a client without a key can then create events, as on the REST API.
- A denial (missing permission, service out of scope) is returned as a tool error the assistant can read, for example `service "payment-api" is outside your scope`.

## Client configuration

Replace `https://tracker.example.com` with the URL of your Tracker (`http://localhost:8080` locally).

### Claude Code

```bash
claude mcp add --transport http tracker https://tracker.example.com/mcp \
  --header "Authorization: Bearer trk_..."
```

### Cursor, Kiro and compatible clients

```json
{
  "mcpServers": {
    "tracker": {
      "type": "http",
      "url": "https://tracker.example.com/mcp",
      "headers": {
        "Authorization": "Bearer trk_..."
      }
    }
  }
}
```

The key name (`type`, `transport`, `serverUrl`…) varies between clients: see your client's documentation for a "Streamable HTTP" MCP server.

### Clients limited to the stdio transport

Clients that can only start a local process can use a stdio-to-HTTP bridge, for example [`mcp-remote`](https://www.npmjs.com/package/mcp-remote):

```json
{
  "mcpServers": {
    "tracker": {
      "command": "npx",
      "args": ["mcp-remote", "https://tracker.example.com/mcp", "--header", "Authorization:Bearer trk_..."]
    }
  }
}
```

## Available tools

All responses are JSON in the REST API format (camelCase fields, enums by name). Lists are paginated by the MCP server: `per_page` (10 by default, 100 at most) and `page` (starting at 1); `totalCount` gives the total number of items. Events are sorted from newest to oldest, the catalog by name.

### Events

| Tool | Parameters | Description |
|------|------------|-------------|
| `list_events` | `per_page`, `page`, `type`, `service`, `status` | Lists events, filtered if a filter is given |
| `today_events` | `per_page`, `page` | Events that start today |
| `search_events` | `source`, `type`, `priority`, `status`, `service`, `environment`, `start_date`, `end_date`, `per_page`, `page` | Multi-criteria search, at least one filter required |
| `get_event` | `event_id` (required) | One event by its id or by the id of its Slack message |
| `create_event` | `title`, `type`, `service`, `environment`, `status` (required); `priority`, `message`, `source`, `owner`, `start_date`, `end_date`, `impact`, `pull_request_link`, `ticket`, `related_id`, `freeze_justification` | Creates an event (see below) |
| `update_event` | `event_id` (required); `status`, `priority`, `title`, `message`, `end_date`, `impact`, `pull_request_link`, `ticket`, `freeze_justification` | Updates an event: only the given fields change |

Accepted values:

- `type`: `deployment`, `operation`, `drift`, `incident`, `rpa_usage`
- `priority`: `P1` to `P5`
- `status`: `start`, `failure`, `success`, `warning`, `error`, `snapshot`, `user_update`, `recommandation`, `open`, `close`, `done`, `in_progress`, `planned`, `waiting_approval`
- `environment`: `development`, `integration`, `TNR`, `UAT`, `recette`, `preproduction`, `production`, `mco`
- `start_date` / `end_date`: filter on the event's start date, in `YYYY-MM-DD` or RFC 3339 format (`2026-01-15T10:30:00Z`)

`create_event` requires the `event:write` permission on the service. Defaults: `priority` `P3`, `source` `mcp`, `owner` the caller, `start_date` now. As on the API, a `deployment` or an `operation` created with the `start` or `in_progress` status sets a lock on the service in its environment, and creation fails if that service is already locked there. `related_id` links the event to an earlier one, for example the end of a deployment to its start.

`update_event` requires the same permission. `end_date` also accepts `now`. Moving a deployment to `start` or `in_progress` sets the lock; moving it to `success`, `failure`, `done`, `close` or `error` releases it. During a strict freeze, starting requires `freeze_justification`: the agent must ask the user for it, never make it up.

### Catalog

| Tool | Parameters | Description |
|------|------------|-------------|
| `list_catalog` | `per_page`, `page` | Services, modules, libraries and containers in the catalog |
| `get_catalog_service` | `service_name` (required) | One catalog entry with its versions, dependencies and links |

### Locks

| Tool | Parameters | Description |
|------|------------|-------------|
| `list_locks` | `per_page`, `page` | Active locks |
| `get_lock` | `lock_id` (required) | One lock by its id |
| `lock_service` | `service`, `environment` (required); `resource`, `who`, `ttl`, `event_id` | Locks a service in an environment |
| `unlock_service` | `lock_id` (required) | Releases a lock |

`lock_service` and `unlock_service` require the `lock:write` permission on the service. `who` defaults to the caller. `ttl` is a duration (`30m`, `4h`, `24h`, from `1m` to `720h`) after which the lock disappears; without it, the lock stays until `unlock_service`.

### Freezes

| Tool | Parameters | Description |
|------|------------|-------------|
| `list_freezes` | `per_page`, `page` | Current or upcoming freezes, from nearest to furthest. For a recurring freeze, `nextStartsAt` and `nextEndsAt` give the current or next period |

A strict freeze refuses to start a deployment or an operation without a justification on the services and environments it covers; an empty list covers them all.

## Troubleshooting

### Check the endpoint

```bash
curl -s https://tracker.example.com/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Authorization: Bearer trk_..." \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

| Symptom | Likely cause |
|---------|--------------|
| `404` on `/mcp` | `MCP_ENABLED=false`, or a Tracker version older than the MCP endpoint |
| `401 invalid or expired credentials` | Unknown, revoked or badly copied API key |
| Tool error `permission denied` | The key (or the anonymous user) lacks the matching permission (`*:read`, `event:write`, `lock:write`) |
| Tool error `outside your scope` | The object belongs to a service outside the scope of the key's team |
| Tool error `password change required` | Session of a user who must change their password: use an API key |
| Empty lists | Team scope without the requested service, or a filter that is too restrictive |

## Migrating from the Python server

The old Python server (`mcp-server/`, stdio, installed with `uv`) has been removed: it called the REST API without authenticating and had to be installed on every machine. To migrate:

1. Create an API key (see [Authentication](#authentication)).
2. In your client configuration, replace the `uvx … tracker-mcp-server` entry with the HTTP configuration above.
3. Tool names are unchanged. Differences: `search_events` no longer accepts `impact` or `slack_id`, which the API did not apply (to find an event by its Slack message, use `get_event`), and `list_catalog`, `get_catalog_service`, `get_event` and `get_lock` now work (the Python server called routes that do not exist).

## Development

The code is in `server/mcp.go`, the end-to-end tests in `server/mcp_test.go` (they need `MONGO_TEST_URI`, see [Development](./DEVELOPMENT.md)).

To add a tool:

1. Declare it with `mcp.AddTool` in `newMCPServer`, with an input struct whose `jsonschema` tags describe the parameters.
2. Call the service with `rpcContext(ctx, <Service>_<Rpc>_FullMethodName)`: the RPC applies permissions and scope itself.
3. Mark it `ReadOnlyHint` if it changes nothing, otherwise `DestructiveHint: false` if it adds or changes without losing anything (`create_event`, `update_event`, `lock_service`) or `true` if it removes something (`unlock_service`), and cover in `mcp_test.go` the case of an out-of-scope team key.
