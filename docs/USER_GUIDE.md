# User guide: timeline, overlaps and insights

BananaOps Tracker records the deployments, operations, incidents, drifts and RPA runs of your infrastructure, the services they touch and the locks that keep them apart.

1. [Finding your way](#finding-your-way)
2. [Events](#events)
3. [Dashboard](#dashboard)
4. [Timeline](#timeline)
5. [Streamline](#streamline)
6. [Calendar](#calendar)
7. [Overlaps](#overlaps)
8. [Insights](#insights)
9. [Catalog](#catalog)
10. [Architecture](#architecture)
11. [Drifts](#drifts)
12. [RPA usage](#rpa-usage)
13. [Locks](#locks)
14. [Links](#links)
15. [Troubleshooting](#troubleshooting)

## Finding your way

- **Navigation** - On the left. It collapses to icons with **Collapse**. A red figure on **Overlaps** counts the overlaps of the day.
- **Search** - `Ctrl+K` or `⌘K` finds links and services of the catalog.
- **New** - Creates an event, a drift, an RPA operation, a lock or a service.
- **Theme** - Cyanotype (dark, the default), Mission paper (light) or the theme of your system.
- **Docs** and **API** - This guide, and the Swagger documentation of your instance.
- **User impact banner** - Shown on every page while an event that affects users is under way. An incident stays there until it is closed.

## Events

### Reading an event

| Stamp | Statuses |
| --- | --- |
| Violet, clock | Planned, waiting approval |
| Blue, spinning | Started, in progress, open |
| Green, check | Success, done, closed |
| Yellow, exclamation mark | Warning |
| Red, cross | Failed, error |
| Grey, i | Snapshot, update, recommendation |

Priorities go from P1 (critical) to P5 (minimal). In the timeline and the dashboard, only production, P1 and P2 are stamped, so that they stand out.

### The event sheet

Select an event anywhere to open its sheet. It shows when it happens, its description and whether users are affected. **More** adds its links, its owner, the people informed and the services that depend on it. **History** lists every change. The arrows step through the events of the page, `Escape` closes the sheet, and the bottom right button opens it as a full page that can be shared.

- **Change the status** - Select the status stamp, or use the main button (**Resolve incident**, **Mark as successful**…).
- **Approve** - Records who approved the event in its history. The owner does not change.
- **Edit** - Everything: title, type, service, environment, owner, priority, status, dates, impact, people informed, description and links. Each change is kept in its history.
- **Delete** - The bin, after a confirmation. A lock held by the event goes with it.
- **Lock** - Locks or unlocks the service in the environment of the event.

### Filters

Most event pages share the same filters: free text, type, status, environment, and under **More filters** priority, service, owner and impact. Each menu shows how many events a value would keep. Filters are kept in the URL: copy it to share a filtered page.

## Dashboard

Today at a glance, refreshed every 30 seconds.

- **Ongoing interventions** - Events started, in progress or open today
- **High impact** - Today's P1 and P2 events, and those that affect users
- **Potential conflicts** - Today's overlaps on the same service and environment
- **Next critical window** - The next event of priority P3 or above, or with an impact
- **Operational window** - The day of each environment, from 00:00 to 24:00
- **Events** - The last eight events of the day

## Timeline

Every event, grouped by day.

- **Views** - All, Production, Open incidents, User impact
- **Period** - Today, 2 to 90 days, or custom dates
- **Sort** - By start, end or creation date, newest or oldest first
- **In flight** - Deployments and operations under way, with the time elapsed

## Streamline

Events on a time axis, one lane per service or per environment, by day, week or month.

- A dashed frame is planned time, a filled bar is done or under way.
- The orange needle is now.
- Hatching marks an overlap on the same service and environment.

## Calendar

A month of events. Select a day to list its events. Hatching in the corner of a day marks an overlap, and the orange number is today.

## Overlaps

Events whose time windows overlap, day by day, with the contacts of each team when the service is in the catalog.

- **Same service and environment** - The default, and what the other pages count
- **Same environment** - Every simultaneous event of an environment

An event without an end date counts as a single moment.

## Insights

Activity over 7 to 90 days or custom dates, compared with the period before, for every service or a single one.

- **Deployment success** - Successful deployments among those that finished
- **Incident resolution** - Median time between the start and the end of closed incidents. It needs an end date.
- **Production changes** - Deployments and operations in production and MCO
- **DORA** - Three of the four DORA keys, on production and MCO, each with its level (Elite, High, Medium, Low) as banded by the DORA reports:
  - *Deployment frequency* - Production deployments per day, week or month
  - *Change failure rate* - Finished deployments that failed, or after which an incident hit their service within 24 hours
  - *Time to restore* - Median time to resolve a production incident
  - The lead time for changes is not shown: Tracker does not know when the code was committed.
- **Evolution** and **Most active services** - Select a column or a service to list its events

## Catalog

The inventory of services and deliverables, filtered by type, language, platform, SLA and owner. Select an entry to open its sheet, or its full page to share it. See [CATALOG.md](./CATALOG.md) for the fields.

- **Right now** - Open incidents, changes under way and locks, shown on every tab
- **Overview** - Version, impact of a failure, deployments and incidents over 30 days, links and contacts, service level, vulnerabilities
- **Dependencies** - Impact map, services that depend on it, services it needs, deliverables with their version
- **Events** - Every event of the last 30 days
- **Infrastructure** - Databases, queues, buckets and other resources

The sheet of a deliverable (library, package, module, chart, container) shows the projects **using it** and its **versions**: the latest one, and the reference projects should use.

## Architecture

How the services of the catalog depend on each other, entry points on the left and foundations on the right. The services whose failure affects the most others are ranked next to the map.

Select a service to centre the map on it:

- **On its left** - The services that fail with it, directly or in cascade
- **On its right** - What it needs to run
- **If it fails** - Number of affected services, critical SLAs and teams to notify
- **What it needs** - Dependencies, deliverables and infrastructure
- **Last 24 h** - Incidents and changes on the service and on what it needs

Only running services count: libraries, packages, modules, charts and containers are listed under **What it needs**, but never affect the impact. Every declared dependency is considered blocking, and an undeclared one is not seen.

The **List** view gives the same figures as a table. The selection is kept in the URL (`?service=payment-api`), so an impact can be shared.

## Drifts

Differences between your infrastructure and its code.

- **Active** and **All** - Active drifts are those not done, closed or successful
- **Link ticket** - Attaches the URL of a ticket to the drift
- **Fixed** - Marks the drift as done and records who fixed it

## RPA usage

Runs of your robots: totals, usage by service, the last six months and the list of operations.

## Locks

Services closed to concurrent changes, with who locked them, since when and when the lock ends. A new lock ends by itself after the chosen time (1 day by default), or stays until unlocked; the lock an event takes ends with the event. **Unlock** asks for your name. Locking a service that is already locked is refused. A deployment or an operation cannot go in progress on a locked service: the message names the event holding the lock.

## Links

Your tools, grouped by category. Links come from the configuration of Tracker, from Homer when it is connected, and from **Add Link**. See [LINKS.md](./LINKS.md).

## Troubleshooting

- **An event is missing** - Check the period, then **Clear** the filters. Pages select events by start date.
- **An overlap is missing** - Both events need an environment, the same service, and dates that overlap.
- **An incident stays in the banner** - Close it from its sheet. An end date is not enough.
- **A service is missing from Architecture** - It has no declared dependency, or its type is a deliverable.
- **A ticket link is wrong** - Short ticket keys use the Jira domain set by your administrator.

Report a bug or suggest a feature on [GitHub](https://github.com/BananaOps/tracker/issues).
