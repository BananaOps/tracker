# API specification

BananaOps Tracker serves the same API over REST (port 8080, under `/api/v1alpha1`) and gRPC (port 8765), both generated from the protobuf files in `proto/`. The API is `v1alpha1`: it can still change between minor releases. Each running instance publishes its OpenAPI specification at `/swagger.json` and an interactive Swagger UI at `/docs`.

## Calling the API

Send an API key in the `Authorization: Bearer` header (see [Authentication](./AUTHENTICATION.md) to create one). Enum fields accept their name or their number: `"type": "deployment"` and `"type": 1` are the same.

```bash
curl -X POST http://localhost:8080/api/v1alpha1/event \
  -H "Authorization: Bearer $TRACKER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"title": "Deploy payment-api v2.4.0",
       "attributes": {"type": "deployment", "service": "payment-api",
         "environment": "production", "status": "success", "priority": "P2"}}'
```

## REST routes

All paths start with `/api/v1alpha1`.

### Events ([guide](./EVENTS.md))

| Method | Path | Action |
|---|---|---|
| POST | `/event` | Create an event |
| PUT | `/event` | Update an event |
| GET | `/event/{id}` | Read an event |
| DELETE | `/event/{id}` | Delete an event |
| GET | `/events/list` | List events |
| GET | `/events/search` | Search events by type, service, environment, status, priority or dates |
| GET | `/events/today` | Today's events |
| GET | `/events/stats`, `/events/stats/monthly` | Counts for the insights |
| GET, POST | `/event/{id}/changelog` | Read or add a changelog entry |
| POST | `/event/{id}/slack` | Attach a Slack message |

### Catalog ([guide](./CATALOG.md))

| Method | Path | Action |
|---|---|---|
| PUT | `/catalog` | Create or update a catalog entry |
| GET | `/catalog` | Read an entry |
| DELETE | `/catalog` | Delete an entry |
| GET | `/catalogs/list` | List entries |
| GET | `/catalog/version-compliance` | Version compliance of the catalog |
| PUT | `/catalog/{name}/versions` | Update the versions of an entry |
| PUT | `/catalog/{name}/dependencies` | Update the dependencies of an entry |

### Locks ([guide](./LOCKS.md))

| Method | Path | Action |
|---|---|---|
| POST | `/lock` | Take a lock |
| GET | `/lock/{id}` | Read a lock |
| PUT | `/lock/{id}` | Update a lock |
| GET | `/unlock/{id}` | Release a lock |
| GET | `/locks/list` | List the locks in force |

### Freezes ([guide](./FREEZES.md))

| Method | Path | Action |
|---|---|---|
| GET | `/freezes` | List freezes |
| POST | `/freezes` | Create a freeze |
| PUT | `/freezes/{id}` | Update a freeze |
| DELETE | `/freezes/{id}` | Delete a freeze |

### Users, teams and API keys ([guide](./AUTHENTICATION.md))

| Method | Path | Action |
|---|---|---|
| GET | `/auth/config` | Sign-in methods enabled |
| GET | `/auth/me` | The current principal |
| GET, POST | `/auth/users` | List or create users |
| PUT | `/auth/users/{id}` | Update a user |
| GET, POST | `/auth/teams` | List or create teams |
| PUT, DELETE | `/auth/teams/{id}` | Update or delete a team |
| GET, POST | `/auth/api-keys` | List or create API keys |
| DELETE | `/auth/api-keys/{id}` | Revoke an API key |

AI agents use the same operations through the [MCP server](./MCP_SERVER.md) at `/mcp`.

## OpenAPI / Swagger

The Tracker API is documented with OpenAPI 2.0 (Swagger). The full specification is generated automatically from the protobuf files.

### Accessing the documentation

- **Interactive Swagger UI**: http://localhost:8080/docs
- **JSON specification**: http://localhost:8080/swagger.json
- **Generated file**: `generated/openapiv2/apidocs.swagger.json`

### Automatic generation

The OpenAPI documentation is generated with `buf generate` from the `google.api.http` annotations in the protobuf files.

## Protobuf definitions

### File layout

```
proto/
├── catalog/v1alpha1/catalog.proto
├── event/v1alpha1/event.proto  
└── lock/v1alpha1/lock.proto
```

### Defined services

#### EventService
- **Package**: `tracker.event.v1alpha1`
- **Go Package**: `proto/event/v1alpha1`
- **Methods**: CreateEvent, UpdateEvent, DeleteEvents, GetEvent, SearchEvents, ListEvents, TodayEvents

#### CatalogService  
- **Package**: `tracker.catalog.v1alpha1`
- **Go Package**: `proto/catalog/v1alpha1`
- **Methods**: CreateUpdateCatalog, GetCatalog, DeleteCatalog, ListCatalogs

#### LockService
- **Package**: `tracker.lock.v1alpha1` 
- **Go Package**: `proto/lock/v1alpha1`
- **Methods**: CreateLock, GetLock, UnLock, ListLocks

### HTTP annotations

Each gRPC method is annotated with `google.api.http` to define the matching REST endpoints:

```protobuf
rpc CreateEvent(CreateEventRequest) returns (CreateEventResponse) {
  option (google.api.http) = {
    post: "/api/v1alpha1/event"
    body: "*"
  };
}
```

### Validation

Messages use `validate/validate.proto` for data validation:

```protobuf
string id = 1 [(validate.rules).string = {uuid: true}];
```

## Code generation

### buf.gen.yaml configuration

The `buf.gen.yaml` file configures code generation:

```yaml
version: v2
managed:
  enabled: true
plugins:
  - local: protoc-gen-go
    out: generated
    opt: paths=source_relative
  - local: protoc-gen-go-grpc  
    out: generated
    opt: paths=source_relative
  - local: protoc-gen-grpc-gateway
    out: generated
    opt: paths=source_relative
  - local: protoc-gen-openapiv2
    out: generated
```

### Generation commands

```bash
# Generate all code
buf generate

# Generate Go only
buf generate --template buf.gen.go.yaml

# Generate OpenAPI only
buf generate --template buf.gen.openapi.yaml
```

### Generated files

```
generated/
├── proto/
│   ├── catalog/v1alpha1/
│   ├── event/v1alpha1/
│   └── lock/v1alpha1/
└── openapiv2/
    └── apidocs.swagger.json
```

## Server integration

The HTTP server automatically includes:
- The REST handlers generated by grpc-gateway
- The Swagger UI documentation through go-swagger
- The OpenAPI specification file

```go
// Swagger UI available at /docs
opts := middleware.SwaggerUIOpts{SpecURL: "/swagger.json"}
sh := middleware.SwaggerUI(opts, nil)
```
