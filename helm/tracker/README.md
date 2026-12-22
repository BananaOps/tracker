# Tracker Helm Chart

This chart deploys BananaOps Tracker, open-source change tracking for SRE and platform teams, on Kubernetes, with an optional MongoDB for its data.

## Description

Tracker puts deployments, operations, incidents and drifts on one timeline, next to a service catalog, locks and freezes. The chart runs the Tracker container (web interface, REST, gRPC and MCP) and, unless you point it to your own database, a MongoDB.

## Prerequisites

- Kubernetes 1.23+
- Helm 3.0+
- Gateway API CRDs (if using HTTPRoute)

## Installation

### Add Repository (if applicable)

```bash
helm repo add tracker https://your-repo-url
helm repo update
```

### Install Chart

```bash
# Install with default values
helm install tracker ./tracker

# Install with custom values
helm install tracker ./tracker -f custom-values.yaml

# Install in specific namespace
helm install tracker ./tracker -n tracker --create-namespace
```

### Using Helmfile

```bash
cd tracker/
helmfile sync
```

## Upgrading

```bash
helm upgrade tracker ./tracker

# With helmfile
helmfile apply
```

### From a chart with the Bitnami MongoDB (0.22.0 and older)

The bundled MongoDB now runs the official `mongo:7.0` image. `helm upgrade` keeps the StatefulSet, the volume and the data. MongoDB restarts once. Back up first, for example with `mongodump`.

- Remove `mongodb.image.*` from your values if you had set it: those images do not work here.
- `mongodb.useStatefulSet: false`: set `mongodb.persistence.existingClaim` to the claim of the former Deployment (`<release>-mongodb`).
- `mongodb.auth.enabled: true` and `mongodb.architecture: replicaset` are refused: move to your own server.
- If Kubernetes answers that the StatefulSet spec cannot be updated (custom labels or annotations on the volume), run `kubectl delete statefulset <release>-mongodb --cascade=orphan`, then upgrade again. The volume is kept.
- The probes need Tracker 0.23.0 or newer. With an older `image.tag`, set `probes.enabled: false`.
- The VictoriaMetrics scrape is only created when the operator is installed. With `helm template`, add `--api-versions operator.victoriametrics.com/v1beta1`.

## Uninstalling

```bash
helm uninstall tracker

# With helmfile
helmfile destroy
```

## Configuration

The following table lists the configurable parameters of the Tracker chart and their default values.

### Global Parameters

| Parameter | Description | Default |
|-----------|-------------|---------|
| `replicaCount` | Number of Tracker replicas | `1` |
| `nameOverride` | String to override the chart name | `""` |
| `fullnameOverride` | String to fully override tracker.fullname | `""` |

### MongoDB Configuration

| Parameter | Description | Default |
|-----------|-------------|---------|
| `mongodb.enabled` | Enable MongoDB deployment | `true` |
| `mongodb.image.repository`, `mongodb.image.tag` | MongoDB image | `mongo`, `7.0` |
| `mongodb.persistence.enabled` | Keep the data in a volume | `true` |
| `mongodb.persistence.size` | Size of the volume | `8Gi` |
| `mongodb.persistence.storageClass` | Storage class | `""` |
| `mongodb.persistence.existingClaim` | Use an existing volume claim | `""` |
| `mongodb.networkPolicy.enabled` | Only let Tracker reach MongoDB | `false` |
| `mongodb.resources` | Resources of MongoDB | See values.yaml |

The bundled MongoDB has one node and no password. In production, use your own server (see [Using External MongoDB](#using-external-mongodb)), or at least enable the network policy.

### Database Environment

| Parameter | Description | Default |
|-----------|-------------|---------|
| `env.db.host` | MongoDB host, empty for the bundled one | `""` |
| `env.db.port` | MongoDB port | `27017` |
| `env.db.name` | Database name | `tracker` |
| `env.db.existingSecret` | Secret with the key `DB_URI`, a full connection string | `""` |

### Authentication

| Parameter | Description | Default |
|-----------|-------------|---------|
| `auth.existingSecret` | Secret whose keys become environment variables: `AUTH_ADMIN_PASSWORD`, `AUTH_SESSION_SECRET`, `AUTH_OIDC_CLIENT_SECRET` | `""` |
| `auth.publicUrl` | Public URL of the interface, required by OIDC | `""` |
| `auth.trustProxy` | Read the client address from `X-Forwarded-For` | `false` |
| `auth.anonymousPermissions` | Permissions without login. `null`: everything except managing access. `[]`: nothing | `null` |
| `auth.sessionTTL` | Lifetime of a session | `""` |
| `auth.oidc.*` | `issuer`, `clientId`, `scopes`, `groupsClaim`, `usernameClaim`, `buttonLabel` | `""` |

Failed logins are counted per pod, so the limit grows with the number of replicas. See [AUTHENTICATION.md](../../docs/AUTHENTICATION.md).

### GitLab Deployments

| Parameter | Description | Default |
|-----------|-------------|---------|
| `integrations.gitlab.existingSecret` | Secret with `INTEGRATION_GITLAB_SIGNING_TOKEN` or `INTEGRATION_GITLAB_SECRET_TOKEN`, see [INTEGRATIONS.md](../../docs/INTEGRATIONS.md) | `""` |
| `integrations.environments` | GitLab environments to record | `""` |

### Probes and Extra Environment

| Parameter | Description | Default |
|-----------|-------------|---------|
| `probes.enabled` | Probes on the metrics port: `/healthz` (process) and `/readyz` (database) | `true` |
| `extraEnv` | More environment variables | `[]` |
| `extraEnvFrom` | More sources of environment variables | `[]` |

### Jira Integration

| Parameter | Description | Default |
|-----------|-------------|---------|
| `env.jira.domain` | Jira domain for ticket creation | `jira.company.com` |
| `env.jira.projectKey` | Jira project key for quick ticket creation | `""` |

### Slack Integration

| Parameter | Description | Default |
|-----------|-------------|---------|
| `env.slack.workspace` | Slack workspace name | `your-workspace` |
| `env.slack.eventsChannel` | Slack channel ID for deployment events | `""` |
| `env.slack.bot.enabled` | Run the Slack bot, see [SLACK.md](../../docs/SLACK.md) | `false` |
| `env.slack.bot.existingSecret` | Secret with the keys `SLACK_BOT_TOKEN` and `SLACK_SIGNING_SECRET` | `""` |
| `env.slack.bot.timezone` | Time zone of the dates and of the digest | `Europe/Paris` |
| `env.slack.bot.digestSchedule` | Cron expression of the daily digest, `off` to disable it | `0 8 * * *` |
| `env.slack.bot.channels.*` | Channel of `deployment`, `operation`, `drift`, `incident` and `rpaUsage` events | `""` |
| `env.slack.bot.ingress.enabled` | Dedicated ingress exposing only the `/slack/` endpoints (the bot must be enabled) | `false` |
| `env.slack.bot.ingress.className` | Ingress class, reachable from the internet | `traefik` |
| `env.slack.bot.ingress.annotations` | Annotations of the Slack ingress | `{}` |
| `env.slack.bot.ingress.host` | Public host Slack calls | `""` |
| `env.slack.bot.ingress.tlsSecretName` | TLS secret of the host | `""` |

### Image Configuration

| Parameter | Description | Default |
|-----------|-------------|---------|
| `image.repository` | Tracker image repository | `bananaops/tracker` |
| `image.pullPolicy` | Image pull policy | `IfNotPresent` |
| `image.tag` | Image tag (defaults to chart appVersion) | `""` |
| `imagePullSecrets` | Image pull secrets | `[]` |

### Service Configuration

| Parameter | Description | Default |
|-----------|-------------|---------|
| `service.type` | Kubernetes Service type | `ClusterIP` |
| `service.grpc.port` | gRPC port | `8765` |
| `service.http.port` | HTTP port | `8080` |
| `service.metrics.port` | Metrics port | `8081` |
| `service.annotations` | Service annotations | `{}` |

### Ingress Configuration

| Parameter | Description | Default |
|-----------|-------------|---------|
| `ingress.enabled` | Enable ingress | `true` |
| `ingress.className` | Ingress class name | `traefik` |
| `ingress.annotations` | Ingress annotations | `{}` |
| `ingress.hosts` | Ingress hosts configuration | See values.yaml |
| `ingress.tls` | Ingress TLS configuration | `[]` |

**Ingress Example:**

```yaml
ingress:
  enabled: true
  className: nginx
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-prod
  hosts:
    - host: tracker.example.com
      paths:
        - path: /
          pathType: Prefix
  tls:
    - secretName: tracker-tls
      hosts:
        - tracker.example.com
```

### Gateway API / HTTPRoute Configuration

| Parameter | Description | Default |
|-----------|-------------|---------|
| `gateway.enabled` | Enable HTTPRoute (Gateway API) | `true` |
| `gateway.name` | Gateway name to attach to | `gateway-tracker` |
| `gateway.namespace` | Gateway namespace (defaults to release namespace) | `""` |
| `gateway.pathType` | Path match type (Exact, PathPrefix, RegularExpression) | `Exact` |
| `gateway.annotations` | HTTPRoute annotations | `{}` |
| `gateway.hosts` | HTTPRoute hosts configuration | See values.yaml |

**Gateway Example:**

```yaml
gateway:
  enabled: true
  name: my-gateway
  namespace: gateway-system
  pathType: PathPrefix
  annotations:
    alerting: tracker-team
  hosts:
    - host: tracker.example.com
      paths:
        - path: /api
        - path: /docs
```

**Path Types:**
- `Exact`: Matches the exact path
- `PathPrefix`: Matches requests with the path prefix
- `RegularExpression`: Matches using regex pattern

### Resource Management

| Parameter | Description | Default |
|-----------|-------------|---------|
| `resources.limits.cpu` | CPU limit | `250m` |
| `resources.limits.memory` | Memory limit | `128Mi` |
| `resources.requests.cpu` | CPU request | `250m` |
| `resources.requests.memory` | Memory request | `128Mi` |

**Resource Example:**

```yaml
resources:
  limits:
    cpu: 500m
    memory: 512Mi
  requests:
    cpu: 250m
    memory: 256Mi
```

### Monitoring Configuration

#### Prometheus ServiceMonitor

| Parameter | Description | Default |
|-----------|-------------|---------|
| `prometheus.monitor.enabled` | Enable Prometheus ServiceMonitor | `false` |
| `prometheus.monitor.additionalLabels` | Additional labels for ServiceMonitor | `{}` |
| `prometheus.monitor.relabelings` | RelabelConfigs for ServiceMonitor | `[]` |
| `prometheus.monitor.scrapeTimeout` | Scrape timeout | `10s` |

#### VictoriaMetrics ServiceScrape

| Parameter | Description | Default |
|-----------|-------------|---------|
| `victoriametrics.monitor.enabled` | Enable VictoriaMetrics ServiceScrape | `true` |
| `victoriametrics.monitor.additionalLabels` | Additional labels for ServiceScrape | `{}` |
| `victoriametrics.monitor.relabelings` | RelabelConfigs for ServiceScrape | `[]` |
| `victoriametrics.monitor.scrapeTimeout` | Scrape timeout | `10s` |

**Monitoring Example:**

```yaml
prometheus:
  monitor:
    enabled: true
    additionalLabels:
      prometheus: kube-prometheus
    scrapeTimeout: 30s
```

### Autoscaling Configuration

| Parameter | Description | Default |
|-----------|-------------|---------|
| `autoscaling.enabled` | Enable Horizontal Pod Autoscaler | `false` |
| `autoscaling.minReplicas` | Minimum number of replicas | `1` |
| `autoscaling.maxReplicas` | Maximum number of replicas | `2` |
| `autoscaling.targetCPUUtilizationPercentage` | Target CPU utilization | `80` |
| `autoscaling.targetMemoryUtilizationPercentage` | Target memory utilization | `80` |

**Autoscaling Example:**

```yaml
autoscaling:
  enabled: true
  minReplicas: 2
  maxReplicas: 10
  targetCPUUtilizationPercentage: 70
  targetMemoryUtilizationPercentage: 75
```

### Security Configuration

| Parameter | Description | Default |
|-----------|-------------|---------|
| `podSecurityContext` | Pod security context | see below |
| `securityContext` | Container security context | see below |
| `podAnnotations` | Pod annotations | `{}` |

The defaults comply with the Kubernetes Pod Security Standard `restricted` profile, so the chart
deploys as-is in namespaces enforcing `pod-security.kubernetes.io/enforce: restricted`.
The image runs as the dedicated unprivileged user `tracker` (UID/GID 65532), owns no writable
files and never writes to disk, so a read-only root filesystem is safe.

**Default security settings:**

```yaml
podSecurityContext:
  runAsNonRoot: true
  runAsUser: 65532
  runAsGroup: 65532
  fsGroup: 65532
  seccompProfile:
    type: RuntimeDefault

securityContext:
  allowPrivilegeEscalation: false
  readOnlyRootFilesystem: true
  capabilities:
    drop:
      - ALL
```

### Node Assignment

| Parameter | Description | Default |
|-----------|-------------|---------|
| `nodeSelector` | Node labels for pod assignment | `{}` |
| `tolerations` | Tolerations for pod assignment | `[]` |
| `affinity` | Affinity rules for pod assignment | `{}` |

**Node Assignment Example:**

```yaml
nodeSelector:
  workload: api

tolerations:
  - key: "dedicated"
    operator: "Equal"
    value: "api"
    effect: "NoSchedule"

affinity:
  podAntiAffinity:
    preferredDuringSchedulingIgnoredDuringExecution:
      - weight: 100
        podAffinityTerm:
          labelSelector:
            matchExpressions:
              - key: app.kubernetes.io/name
                operator: In
                values:
                  - tracker
          topologyKey: kubernetes.io/hostname
```

## Common Configurations

### Production Configuration

```yaml
replicaCount: 3

image:
  repository: your-registry.com/tracker
  tag: "0.12.0"
  pullPolicy: Always

resources:
  limits:
    cpu: 1000m
    memory: 1Gi
  requests:
    cpu: 500m
    memory: 512Mi

autoscaling:
  enabled: true
  minReplicas: 3
  maxReplicas: 10
  targetCPUUtilizationPercentage: 70

mongodb:
  enabled: false

auth:
  existingSecret: tracker-auth
  publicUrl: https://tracker.production.com

ingress:
  enabled: true
  className: nginx
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-prod
    nginx.ingress.kubernetes.io/rate-limit: "100"
  hosts:
    - host: tracker.production.com
      paths:
        - path: /
          pathType: Prefix
  tls:
    - secretName: tracker-tls
      hosts:
        - tracker.production.com

env:
  db:
    existingSecret: tracker-db
  jira:
    domain: "company.atlassian.net"
    projectKey: "TRACK"
  slack:
    workspace: "company"
    eventsChannel: "C01234ABCDE"

prometheus:
  monitor:
    enabled: true
    additionalLabels:
      prometheus: kube-prometheus
```

### Development Configuration

```yaml
replicaCount: 1

image:
  repository: bananaops/tracker
  tag: "latest"
  pullPolicy: Always

resources:
  limits:
    cpu: 250m
    memory: 128Mi
  requests:
    cpu: 100m
    memory: 64Mi

mongodb:
  enabled: true

ingress:
  enabled: true
  className: traefik
  hosts:
    - host: tracker.local
      paths:
        - path: /
          pathType: Prefix

gateway:
  enabled: false
```

### Using External MongoDB

```yaml
mongodb:
  enabled: false

env:
  db:
    existingSecret: tracker-db
```

```bash
kubectl create secret generic tracker-db \
  --from-literal=DB_URI='mongodb://user:password@mongodb.external.com:27017/?authSource=admin'
```

## Ports

Tracker exposes the following ports:

- **8080**: HTTP API endpoint
- **8765**: gRPC endpoint
- **8081**: Metrics endpoint (Prometheus compatible)

## Environment Variables

The following environment variables are automatically configured:

- `DB_HOST`: MongoDB host
- `DB_PORT`: MongoDB port
- `HTTP_PORT`: HTTP server port
- `GRPC_PORT`: gRPC server port
- `JIRA_DOMAIN`: Jira integration domain
- `JIRA_PROJECT_KEY`: Jira project key
- `SLACK_WORKSPACE`: Slack workspace name
- `SLACK_EVENTS_CHANNEL`: Slack events channel ID

## Accessing Tracker

### Port Forwarding (Development)

```bash
kubectl port-forward svc/tracker 8080:8080 -n tracker

# Access the API
curl http://localhost:8080/api/v1alpha1/events/today
```

### Through Ingress

```bash
curl https://tracker.example.com/api/v1alpha1/events/today
```

## Monitoring

Tracker exposes Prometheus-compatible metrics on port 8081:

```bash
kubectl port-forward svc/tracker 8081:8081
curl http://localhost:8081/metrics
```

## Troubleshooting

### Check Pod Status

```bash
kubectl get pods -n tracker
kubectl describe pod <pod-name> -n tracker
kubectl logs <pod-name> -n tracker
```

### Check Service

```bash
kubectl get svc -n tracker
kubectl describe svc tracker -n tracker
```

### Check Ingress/HTTPRoute

```bash
# For Ingress
kubectl get ingress -n tracker
kubectl describe ingress tracker -n tracker

# For HTTPRoute
kubectl get httproute -n tracker
kubectl describe httproute tracker -n tracker
```

### Common Issues

**Pod fails to start:**
- Check MongoDB connectivity
- Verify image pull secrets if using private registry
- Review resource limits

**Cannot access service:**
- Verify ingress/httproute configuration
- Check gateway configuration and status
- Verify DNS resolution

**MongoDB connection errors:**
- Check MongoDB pod status
- Verify service name and port
- Check authentication credentials

## Support

For issues and questions:
- GitHub Issues: [tracker repository]
- Documentation: [tracker docs]

## License

[Specify your license]
