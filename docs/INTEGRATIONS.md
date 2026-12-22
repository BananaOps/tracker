# Integrations: GitLab deployments

GitLab tells Tracker about each deployment, with a webhook. Your pipelines do not change: the jobs that declare `environment:` are enough.

Each deployment gets one event, created by its first notification and updated by the next ones. Its source is `gitlab`, its priority `P3`. Delivered twice or out of order, a notification changes nothing.

## Set up

1. In GitLab, on the group (Premium) or on each project, open **Settings > Webhooks** and add:
   - URL: `https://tracker.example.com/api/v1alpha1/integrations/gitlab/webhook`
   - Trigger: **Deployment events** only
   - SSL verification: enabled
   - Secret: the signing token if your GitLab offers it, the secret token otherwise
2. Give Tracker the same secret, from a Kubernetes Secret or your secret manager, and restart it.
3. Use **Test > Deployment events** in GitLab. Tracker answers `200` or `202`.

The endpoint only exists when a secret is set.

| Variable | Default | Description |
|----------|---------|-------------|
| `INTEGRATION_GITLAB_SIGNING_TOKEN` | - | Signing token (`whsec_...`). Recommended: each delivery is signed |
| `INTEGRATION_GITLAB_SECRET_TOKEN` | - | Secret token, 16 characters or more. Ignored when the signing token is set |
| `INTEGRATION_ENVIRONMENTS` | `production=production,staging=preproduction` | GitLab environments to record, and the Tracker environment of each |
| `INTEGRATION_WEBHOOK_TOLERANCE` | `24h` | Accepted age of a signed delivery |

With Helm, create a Secret with one of the two tokens as key and set `integrations.gitlab.existingSecret`.

## What is recorded

**Environment.** The part of the GitLab environment before the first `/`, then its tier, is looked up in `INTEGRATION_ENVIRONMENTS`. Other environments, such as `review/*`, are ignored.

**Service.** The catalog entry whose repository is the GitLab project. If there is none, or several, the name of the project.

| GitLab status | Tracker status |
|---|---|
| `running` | `start`, takes the lock of the service |
| `success` | `success` |
| `failed` | `failure` |
| `canceled`, `rejected` | `close` |
| `blocked` | `waiting_approval` |
| others | ignored |

**Locks.** A deployment of a locked service is still recorded: refusing it would not stop it, only hide it. It takes no lock, and its history says who held the service. To stop it for real, check the lock in the pipeline, see [LOCKS.md](./LOCKS.md).

**Freezes.** A deployment during a [freeze](./FREEZES.md) is recorded too, with a note in its history.

**Slack.** With the [Slack bot](./SLACK.md), these events are posted like the others, pre-production included. Remove `staging` from `INTEGRATION_ENVIRONMENTS` if that is too much.

## Troubleshooting

| Answer | Meaning |
|---|---|
| `200` | Recorded |
| `202` | Ignored, with the reason: `unmapped environment`, `unsupported status`, `stale` (already applied or late), `event deleted`... |
| `400` | Incomplete or malformed payload |
| `401` | Wrong secret, or delivery older than the tolerance |
| `404` | No secret is set in Tracker |
| `500` | The deployment could not be recorded, see the logs |

GitLab does not retry a failed delivery. If the end of a deployment is lost, its event stays in progress and keeps its lock: resend the delivery from **Settings > Webhooks > Edit > Recent events**, or close the event in Tracker.

`tracker_integration_webhooks_total{source,result}` counts the deliveries.

## Security

A verified delivery can create and update deployment events on any service, and nothing else. The secret is shared by every project that uses the webhook: whoever knows it can announce a deployment.
