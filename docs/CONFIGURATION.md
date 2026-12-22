# Configuration

Tracker reads its configuration from environment variables when it starts. With Helm, use the values of the [chart](../helm/tracker/README.md).

## Database

| Variable | Default | Description |
|----------|---------|-------------|
| `DB_URI` | - | Full MongoDB connection string. Replaces `DB_HOST`, `DB_PORT`, `DB_USERNAME` and `DB_PASSWORD` |
| `DB_HOST` | `127.0.0.1` | MongoDB host |
| `DB_PORT` | `27017` | MongoDB port |
| `DB_NAME` | `tracker` | Database name |
| `DB_USERNAME`, `DB_PASSWORD` | - | For FerretDB or LDAP: the connection uses TLS and the `PLAIN` mechanism |
| `DB_CA_FILE` | - | CA certificate (PEM) of the server |
| `DB_CERT_FILE`, `DB_KEY_FILE` | - | Client certificate, with `DB_CA_FILE` |
| `DB_EVENT_COLLECTION` | `events` | Collection of the events |
| `DB_LOCK_COLLECTION` | `locks` | Collection of the locks |

A MongoDB server with a password, a replica set or Atlas needs `DB_URI`. Percent-encode the special characters of the password. The options of the driver, such as the pool size or the timeouts, go in the connection string:

```bash
DB_URI=mongodb://user:password@mongo1:27017,mongo2:27017/?authSource=admin&replicaSet=rs0&maxPoolSize=50
DB_NAME=tracker
```

Indexes are created at startup.

## Server

| Variable | Default | Description |
|----------|---------|-------------|
| `HTTP_PORT` | `8080` | Web interface and REST API |
| `GRPC_PORT` | `8765` | gRPC API |
| `METRICS_PORT` | `8081` | `/metrics` (Prometheus), `/healthz` and `/readyz`. Keep it private |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error`. Logs are JSON, on the standard output |
| `MCP_ENABLED` | `true` | Serve the endpoint for AI agents at `/mcp`, see [MCP_SERVER.md](./MCP_SERVER.md) |

Tracker has no setting for TLS, CORS or a general rate limit: put it behind a reverse proxy for those. Only failed logins are limited.

## Authentication

| Variable | Default | Description |
|----------|---------|-------------|
| `AUTH_ANONYMOUS_PERMISSIONS` | all except `access:manage` | Comma separated permissions granted to unauthenticated callers. Set it to an empty value to require authentication everywhere. The default becomes empty in the next major release. |
| `AUTH_ADMIN_PASSWORD` | - | Password of the initial `admin` account. Only used when no user exists yet. When unset, run `tracker admin-password` to get one. |
| `AUTH_SESSION_SECRET` | persisted in MongoDB | Base64 secret (32 bytes minimum) signing session cookies. Set it explicitly when running several replicas without a shared database secret. |
| `AUTH_SESSION_TTL` | `12h` | Session lifetime. |
| `AUTH_PUBLIC_URL` | - | Public URL of the UI. An `https` URL makes cookies `Secure`. Required with OIDC, where it is the base of the redirect URI (`scheme://host[:port]`, no path). |
| `AUTH_COOKIE_SECURE` | `false` | Force the `Secure` flag on cookies. |
| `AUTH_TRUST_PROXY` | `false` | Use the last entry of `X-Forwarded-For` as client IP for login rate limiting, and `X-Forwarded-Proto` to decide the request scheme. Only enable it behind a reverse proxy that appends the peer address to the header. |
| `AUTH_OIDC_ISSUER` | - | OpenID Connect issuer URL. Setting it enables single sign-on. `https` only (`http` for loopback). Must match the token `iss` exactly. |
| `AUTH_OIDC_CLIENT_ID` | - | OIDC client ID. Required with an issuer. |
| `AUTH_OIDC_CLIENT_SECRET` | - | OIDC client secret. Required with an issuer. Keep it in a secret store. |
| `AUTH_OIDC_SCOPES` | `openid profile email` | Requested scopes, space or comma separated. |
| `AUTH_OIDC_GROUPS_CLAIM` | `groups` | `id_token` claim carrying the groups used for team mapping. |
| `AUTH_OIDC_USERNAME_CLAIM` | `preferred_username` | `id_token` claim used as username, `email` as fallback. |
| `AUTH_OIDC_USER_PROVISIONING` | `true` | Create accounts at first OIDC login. |
| `AUTH_OIDC_TEAM_SYNC` | `true` | Synchronize teams from the groups claim at each login. |
| `AUTH_OIDC_BUTTON_LABEL` | `Single Sign-On` | Label of the login button (64 characters max). |

Teams can be restricted to a list of catalog services, see [Service scope](./AUTHENTICATION.md#service-scope). The scope is managed through the teams API, not through environment variables.

When `AUTH_ANONYMOUS_PERMISSIONS` is set, its value is used as is, even when empty. When it is unset, the default is the read-only set `event:read,catalog:read,lock:read,links:read` if `DEMO_MODE=true`, otherwise every permission except `access:manage` (transitional default, with a startup warning).

See [AUTHENTICATION.md](AUTHENTICATION.md) for permissions, teams and API keys, and [Single Sign-On](AUTHENTICATION.md#single-sign-on-openid-connect) for the OpenID Connect setup, redirect URI and identity provider recipes.

**Example:**
```bash
AUTH_ANONYMOUS_PERMISSIONS=event:read,catalog:read
AUTH_ADMIN_PASSWORD=change-me-at-first-login
AUTH_PUBLIC_URL=https://tracker.example.com
```

**Example with OpenID Connect:**
```bash
AUTH_PUBLIC_URL=https://tracker.example.com
AUTH_OIDC_ISSUER=https://keycloak.example.com/realms/main
AUTH_OIDC_CLIENT_ID=tracker
AUTH_OIDC_CLIENT_SECRET=<from your secret store>
# Redirect URI to register: https://tracker.example.com/api/v1alpha1/auth/oidc/callback
```

## Web interface

| Variable | Default | Description |
|----------|---------|-------------|
| `JIRA_DOMAIN` | `your-domain.atlassian.net` | Jira host, for the links of the tickets |
| `JIRA_PROJECT_KEY` | - | Jira project |
| `SLACK_WORKSPACE` | `your-workspace` | Slack workspace, for the links of the messages |
| `SLACK_EVENTS_CHANNEL` | - | Id of the events channel, linked in the menu |
| `HOMER_URL` | - | Homer dashboard whose links are shown, see [LINKS.md](./LINKS.md) |
| `CLARITY_PROJECT_ID` | - | Microsoft Clarity project. Empty: no analytics |
| `DEMO_MODE` | `false` | Demo banner. Visitors can only read, unless `AUTH_ANONYMOUS_PERMISSIONS` is set |
| `DEMO_SEED` | `false` | With `DEMO_MODE=true`: at every start, erase the events, catalog, locks and freezes and write the demo dataset, dated from now. Users, teams and API keys are kept. `tracker demo-seed` does the same on demand |
| `BUY_ME_COFFEE_URL` | - | Link of the demo banner |

## Integrations

The Slack bot has its own variables, see [SLACK.md](./SLACK.md).

## Example

```yaml
services:
  mongodb:
    image: mongo:7
    restart: always
    environment:
      MONGO_INITDB_ROOT_USERNAME: admin
      MONGO_INITDB_ROOT_PASSWORD: ${MONGO_PASSWORD}
    volumes:
      - mongodb_data:/data/db

  tracker:
    image: bananaops/tracker:latest
    restart: always
    environment:
      DB_URI: mongodb://admin:${MONGO_PASSWORD}@mongodb:27017/?authSource=admin
      AUTH_PUBLIC_URL: https://tracker.example.com
    ports:
      - "8080:8080"
    depends_on:
      - mongodb

volumes:
  mongodb_data:
```
