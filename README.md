<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/banner-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/banner-light.png">
  <img src="./docs/assets/banner-dark.png" alt="Tracker: every deployment, incident and drift on one timeline" width="100%">
</picture>

<p align="center">
  <a href="https://github.com/BananaOps/tracker/releases"><img src="https://img.shields.io/github/v/release/BananaOps/tracker?include_prereleases&label=release" alt="Latest release"></a>
  <a href="https://github.com/BananaOps/tracker/actions/workflows/release.yml"><img src="https://github.com/BananaOps/tracker/actions/workflows/release.yml/badge.svg" alt="Release build"></a>
  <a href="https://hub.docker.com/r/bananaops/tracker"><img src="https://img.shields.io/docker/pulls/bananaops/tracker" alt="Docker pulls"></a>
  <a href="https://hub.docker.com/r/bananaops/tracker/tags"><img src="https://img.shields.io/docker/image-size/bananaops/tracker/latest?label=image" alt="Image size"></a>
  <a href="./go.mod"><img src="https://img.shields.io/github/go-mod/go-version/BananaOps/tracker" alt="Go version"></a>
  <a href="https://github.com/BananaOps/tracker/commits/main"><img src="https://img.shields.io/github/last-commit/BananaOps/tracker" alt="Last commit"></a>
  <a href="https://www.conventionalcommits.org"><img src="https://img.shields.io/badge/commits-conventional-FE5196?logo=conventionalcommits&logoColor=white" alt="Conventional Commits"></a>
  <a href="https://github.com/BananaOps/tracker/blob/main/LICENSE"><img src="https://img.shields.io/github/license/BananaOps/tracker" alt="License"></a>
</p>

<p align="center">
  <a href="https://tracker-demo.bananaops.cloud"><b>Live demo</b></a> ·
  <a href="#quick-start"><b>Quick start</b></a> ·
  <a href="./docs/README.md"><b>Documentation</b></a> ·
  <a href="./docs/api-specification.md"><b>API</b></a> ·
  <a href="./CONTRIBUTING.md"><b>Contributing</b></a>
</p>

---

**Tracker** is an open-source change tracking platform for platform and SRE teams. It records every deployment, operation, incident, drift and automation run in one place, keeps a catalog of the services they touch, and coordinates changes with locks and freezes. When something breaks, you see what changed, where, and who is impacted.

It ships as a single container (Go backend and React interface) on top of MongoDB or FerretDB, and exposes a gRPC API, a REST API, a Slack bot and an MCP endpoint for AI agents.

## Highlights

| | |
| --- | --- |
| **Event timeline** | Deployments, operations, incidents, drifts and RPA runs with priority, status, environment, owner, impact and links to pull requests and tickets. Every change to an event is kept in its changelog. |
| **Overlap detection** | Streamline (Gantt) and calendar views flag changes that run at the same time on the same service or environment. |
| **Service catalog** | Services, modules, libraries and containers with versions, owners, repositories and dependencies. The architecture view shows what fails with a service and which teams to notify. |
| **Locks** | Take a lock on a service and environment before a change. A lock can expire by itself, so a forgotten one never blocks a team. |
| **Freezes** | Hold deployments during sensitive periods, once or every week, in your own time zone. |
| **Insights and DORA** | Event trends, top services, and three of the four DORA metrics for production: deployment frequency, change failure rate and time to restore. |
| **Integrations** | Slack bot, GitLab deployment webhooks, Homer links, Prometheus metrics, and an MCP server for Claude, Cursor and other agents. |
| **Access control** | Teams, permissions, API keys and OpenID Connect single sign-on. |

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="./docs/assets/screenshots/dashboard.png" alt="Dashboard"><br><sub><b>Dashboard</b>: activity, environments and the live stream of events.</sub></td>
    <td width="50%"><img src="./docs/assets/screenshots/streamline.png" alt="Streamline"><br><sub><b>Streamline</b>: changes per service on a timeline, overlaps highlighted.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="./docs/assets/screenshots/timeline.png" alt="Timeline"><br><sub><b>Timeline</b>: every event, filtered by type, environment, priority and status.</sub></td>
    <td width="50%"><img src="./docs/assets/screenshots/architecture.png" alt="Architecture"><br><sub><b>Architecture</b>: dependencies of a service and the teams to notify.</sub></td>
  </tr>
</table>

<details>
<summary>More screens: calendar, overlaps, insights, catalog, locks, drifts, RPA, links</summary>
<br>
<table>
  <tr>
    <td width="50%"><img src="./docs/assets/screenshots/calendar.png" alt="Calendar"><br><sub><b>Calendar</b></sub></td>
    <td width="50%"><img src="./docs/assets/screenshots/overlaps.png" alt="Overlaps"><br><sub><b>Overlaps</b></sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="./docs/assets/screenshots/insights.png" alt="Insights"><br><sub><b>Insights</b></sub></td>
    <td width="50%"><img src="./docs/assets/screenshots/catalog.png" alt="Catalog"><br><sub><b>Catalog</b></sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="./docs/assets/screenshots/locks.png" alt="Locks"><br><sub><b>Locks</b></sub></td>
    <td width="50%"><img src="./docs/assets/screenshots/drifts.png" alt="Drifts"><br><sub><b>Drifts</b></sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="./docs/assets/screenshots/rpa.png" alt="RPA usage"><br><sub><b>RPA usage</b></sub></td>
    <td width="50%"><img src="./docs/assets/screenshots/links.png" alt="Links"><br><sub><b>Links</b></sub></td>
  </tr>
</table>
</details>

## Quick start

### Docker Compose

```bash
git clone https://github.com/BananaOps/tracker.git
cd tracker
DEMO_MODE=false docker compose up -d
```

The bundled `docker-compose.yml` starts MongoDB and Tracker. Without `DEMO_MODE=false` it runs as the public demo, where visitors can only read.

| Endpoint | Address |
| --- | --- |
| Web interface | http://localhost:8080 |
| REST API and Swagger UI | http://localhost:8080/api/v1alpha1, http://localhost:8080/docs |
| gRPC | localhost:8765 |
| Prometheus metrics | http://localhost:8081/metrics |
| MCP endpoint | http://localhost:8080/mcp |

### Kubernetes

```bash
helm repo add bananaops https://bananaops.github.io/tracker
helm install tracker bananaops/tracker
```

The chart deploys MongoDB by default. See the [chart documentation](./helm/tracker/README.md) for ingress, Gateway API, OpenShift and authentication settings.

### Before production

Until the next major release, anonymous callers get every permission except user management. Restrict them with `AUTH_ANONYMOUS_PERMISSIONS`, create an administrator, and give your pipelines API keys. See [Authentication](./docs/AUTHENTICATION.md).

## Usage

Record a deployment from a pipeline:

```bash
curl -X POST http://localhost:8080/api/v1alpha1/event \
  -H "Authorization: Bearer $TRACKER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Deploy payment-api v2.4.0",
    "attributes": {
      "message": "Deployed by GitHub Actions",
      "type": "deployment",
      "priority": "P2",
      "service": "payment-api",
      "status": "success",
      "environment": "production",
      "owner": "payments"
    },
    "links": { "pullRequestLink": "https://github.com/acme/payment-api/pull/123" }
  }'
```

Lock the service for an hour while the change runs, then release it:

```bash
curl -X POST http://localhost:8080/api/v1alpha1/lock \
  -H "Authorization: Bearer $TRACKER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "service": "payment-api", "environment": "production", "who": "ci-pipeline-123", "ttl": "3600s" }'

curl http://localhost:8080/api/v1alpha1/unlock/<lock-id> \
  -H "Authorization: Bearer $TRACKER_API_KEY"
```

Find what changed on a service in production:

```bash
curl "http://localhost:8080/api/v1alpha1/events/search?service=payment-api&environment=production" \
  -H "Authorization: Bearer $TRACKER_API_KEY"
```

Event types are `deployment`, `operation`, `drift`, `incident` and `rpa_usage`. The [events guide](./docs/EVENTS.md) and the Swagger UI at `/docs` list every field and route.

## Documentation

| Topic | Guide |
| --- | --- |
| Install and configure | [Installation](./docs/INSTALLATION.md) · [Configuration](./docs/CONFIGURATION.md) · [Authentication](./docs/AUTHENTICATION.md) · [Helm chart](./helm/tracker/README.md) |
| Use | [User guide](./docs/USER_GUIDE.md) · [Events](./docs/EVENTS.md) · [Catalog](./docs/CATALOG.md) · [Locks](./docs/LOCKS.md) · [Freezes](./docs/FREEZES.md) · [Links](./docs/LINKS.md) |
| Integrate | [API](./docs/api-specification.md) · [Slack bot](./docs/SLACK.md) · [GitLab deployments](./docs/INTEGRATIONS.md) · [MCP server](./docs/MCP_SERVER.md) |
| Develop | [Development](./docs/DEVELOPMENT.md) · [Design system](./docs/design-system/README.md) · [Contributing](./CONTRIBUTING.md) |

## Architecture

```
 Browser ─┐                      ┌───────────────────────────────────────────┐
 CI / CD ─┼── HTTP :8080 ───────▶│ Tracker                                   │
 Agents  ─┤   REST, /mcp, /docs, │   auth: sessions, API keys, OIDC          │
 Slack   ─┘   /slack, web UI     │   services: events, catalog, locks,       │      ┌──────────────┐
                                 │             freezes, access               │─────▶│ MongoDB      │
 gRPC clients ── gRPC :8765 ────▶│   Slack bot, GitLab webhook               │      │ or FerretDB  │
 Prometheus ──── metrics :8081 ─▶│                                           │      └──────────────┘
                                 └───────────────────────────────────────────┘
```

One Go binary serves the React interface, the REST API (grpc-gateway, in process), the gRPC API and the MCP endpoint. The API is defined in Protocol Buffers under [`proto/`](./proto). Every route is authorized against a single permission table.

**Stack:** Go, gRPC, grpc-gateway, Protocol Buffers (Buf), MongoDB or FerretDB, React 19, TypeScript, Vite, Tailwind CSS, TanStack Query, Helm.

## Roadmap

- Flux and GitHub Actions integrations

Ideas and feedback are welcome in [Discussions](https://github.com/BananaOps/tracker/discussions).

## Contributing

Contributions are welcome: bug reports, documentation, features. Read the [contributing guide](./CONTRIBUTING.md) to set up the project, then look for issues labelled [`good first issue`](https://github.com/BananaOps/tracker/labels/good%20first%20issue). Commits follow [Conventional Commits](https://www.conventionalcommits.org/); releases and the changelog are generated by release-please.

<!-- CONTRIBUTORS_START -->
<!-- CONTRIBUTORS_END -->

## License

Tracker is released under the [Apache License 2.0](./LICENSE).

<p align="center"><sub>Built by the <a href="https://github.com/BananaOps">BananaOps</a> community. If Tracker helps your team, a star helps others find it.</sub></p>
