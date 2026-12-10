# Freezes

A freeze is a period during which deployments and operations should not start: holidays, a sale, a migration. Manage them on the **Freezes** page, with the `lock:write` permission.

A freeze covers some environments and some services, or all of them. A team limited to some services can only freeze those.

| | Strict freeze | Soft freeze |
|---|---|---|
| Start a deployment or an operation | Needs a justification | Allowed |
| Plan one, or finish one already running | Allowed | Allowed |
| Deployment announced by [GitLab](./INTEGRATIONS.md) | Recorded: it already happens | Recorded |
| Incident, drift, RPA usage | Never blocked | Never blocked |

Anyone who can write the event can give a justification. The history of the event keeps the name of the freeze and the justification. The web interface and Slack ask for it.

While a freeze is in force, a banner shows on every page. The calendar shows all of them.

## Repeated freezes

A freeze can come back every week, every 2 weeks or every 4 weeks, for good or up to a last day: no deployment on Friday afternoons, a monthly closing. Its first period gives the days and hours, for example Friday 16:00 to Monday 08:00; each period must end before the next one starts.

The hours are kept in the time zone of whoever created the freeze, also across daylight saving changes. The Freezes page shows the period in force, or the next one.

## API

`GET`, `POST` on `/api/v1alpha1/freezes`, `PUT` and `DELETE` on `/api/v1alpha1/freezes/{id}`:

```bash
curl -X POST https://tracker.example.com/api/v1alpha1/freezes \
  -H 'Content-Type: application/json' -H "X-Api-Key: $TRACKER_KEY" \
  -d '{"title":"Holidays","strict":true,"environments":["production"],"starts_at":"2026-12-20T00:00:00Z","ends_at":"2027-01-03T00:00:00Z"}'
```

For a repeated freeze, add `repeat_weeks` (1 to 4), `time_zone` (such as `Europe/Paris`, default UTC) and, if it ends, `repeat_until`: the last period starts at the latest then. The answer gives `next_starts_at` and `next_ends_at`, the period in force or to come, absent once the freeze is over.

```bash
  -d '{"title":"Weekends","strict":true,"environments":["production"],"starts_at":"2027-01-08T15:00:00Z","ends_at":"2027-01-11T07:00:00Z","repeat_weeks":1,"time_zone":"Europe/Paris"}'
```

Creating an event with the status `start` or `in_progress`, or setting it, during a strict freeze answers HTTP 400 with the code `9` (gRPC `FAILED_PRECONDITION`). Send it again with `freeze_justification`, next to `title`.
