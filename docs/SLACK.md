# Slack bot

Tracker includes its Slack bot. It replaces the separate `tracker-slack` application.

## What it does

- `/deployment`, `/operation`, `/drift`, `/incident` and `/rpa_usage` open a form and create an event.
- `/today` lists the events of the day in the channel.
- Every event starting today gets a message in the channel of its type, whether it comes from Slack, the web interface or the API. The check runs every minute.
- The message has buttons to edit, approve, reject or close the event, and a menu to change its status.
- The message follows the event: its text and reaction change wherever the change is made, and the thread tells who changed the status.
- During a strict [freeze](./FREEZES.md), starting an event asks for a justification.
- A digest of the day goes to the deployment channel every morning.

## Slack app

The quickest way is the manifest [`slack-app-manifest.yaml`](./slack-app-manifest.yaml). On <https://api.slack.com/apps>, choose **Create New App**, then **From an app manifest**. Pick the workspace, paste the file and replace `tracker.example.com` with your host. Then install the app and copy its bot token and signing secret (see [Configuration](#configuration)).

To set the app up by hand, give it the bot scopes `chat:write`, `commands`, `reactions:read` and `reactions:write`, the six slash commands, and the URLs below.

Either way, invite the bot to each channel. For the app icon, upload [`slack-app-icon.png`](./assets/slack-app-icon.png) under **Basic Information**, **Display Information** (Slack does not take icons from a manifest).

| Setting | URL |
|---------|-----|
| Slash Commands, Request URL of each command | `https://tracker.example.com/slack/command` |
| Interactivity & Shortcuts, Request URL | `https://tracker.example.com/slack/interactive_api_endpoint` |
| Interactivity & Shortcuts, Options Load URL | `https://tracker.example.com/slack/option-load-endpoint` |

Slack must reach `/slack/` from the internet. If Tracker is on a private network, expose that path only. The Helm chart has a dedicated ingress for this, limited to the three endpoints above:

```yaml
env:
  slack:
    bot:
      enabled: true
      existingSecret: tracker-slack
      ingress:
        enabled: true
        className: traefik-public
        host: tracker-slack.example.com
        tlsSecretName: tracker-slack-tls
```

Use that host in the URLs of the Slack app.

## Configuration

The bot starts when both `SLACK_BOT_TOKEN` and `SLACK_SIGNING_SECRET` are set.

| Variable | Default | Description |
|----------|---------|-------------|
| `SLACK_BOT_TOKEN` | - | Bot token (`xoxb-...`) |
| `SLACK_SIGNING_SECRET` | - | Signing secret of the app |
| `TRACKER_DEPLOYMENT_CHANNEL` | - | Channel of deployments, and of the digest |
| `TRACKER_OPERATION_CHANNEL` | - | Channel of operations |
| `TRACKER_DRIFT_CHANNEL` | - | Channel of drifts |
| `TRACKER_INCIDENT_CHANNEL` | - | Channel of incidents |
| `TRACKER_RPA_USAGE_CHANNEL` | - | Channel of RPA usage |
| `TRACKER_TIMEZONE` | `UTC` | Time zone of the dates and of the digest |
| `TRACKER_SLACK_CRON_MESSAGE` | `0 8 * * *` | Cron expression of the digest, `off` to disable it |
| `TRACKER_SLACK_WORKSPACE` | `SLACK_WORKSPACE` | Workspace name, for the links of the digest |

A type without a channel is not posted. With Helm, use `env.slack.bot` and keep the token and the secret in a Kubernetes Secret.

## Access

To let people sign in to Tracker with their Slack account, see the Slack recipe in [Authentication](./AUTHENTICATION.md#slack). It uses a separate Slack app.


Slack requests are authenticated by their signature. The bot then acts with its own rights: it reads and writes the events of every service. Anyone who can use the commands in the workspace can therefore write events, whatever `AUTH_ANONYMOUS_PERMISSIONS` and the Tracker teams say. The changelog of the event names the Slack user.

## Moving from tracker-slack

1. Copy the variables of `tracker-slack` to Tracker. The names are the same. `TRACKER_HOST` is no longer used.
2. Stop `tracker-slack` before starting the new version of Tracker: both running would post each event twice.
3. Replace the host in the URLs of the Slack app. The paths are the same.

Messages already posted keep working. The schedule of the digest is now read in `TRACKER_TIMEZONE`, not in the time zone of the container. Forms left open during the switch have to be opened again.
