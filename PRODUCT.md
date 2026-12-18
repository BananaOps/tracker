# Product

## Register

product

## Users

SRE and platform engineers. They record every change to production (deployments, operations, drifts, incidents, RPA runs), take locks and set freezes before risky work, and keep the service catalog current. Their sharpest moment is an incident: something broke, and within seconds they need to know what changed, on which service, in which environment, and who is impacted. The rest of the time they plan: spotting overlapping changes, checking that a freeze is respected, reading the DORA figures for production.

They work on desktop screens, laptop and larger. There is no mobile use to design for.

Developers, managers, CI pipelines and AI agents (through the API and the MCP endpoint) also write and read events, but the interface is designed for the SRE first.

## Product Purpose

Tracker is the single timeline of changes for an organisation's systems, with the catalog of the services they touch and the coordination tools around them (locks, freezes, approvals). It exists so that "what changed?" always has a fast, trustworthy answer, and so that two teams never change the same thing at the same time without knowing it.

Success: during an incident, the responder finds the change that matters in a glance; before a change, nobody is surprised by an overlap, a lock or a freeze.

## Brand Personality

Precise, calm, technical. The interface reads like an engineer's drawing ("Plan de mission"): rigorous, legible at 2 am, with nothing added for show. It states facts plainly and lets the data carry the weight. The present moment and user impact are the only things that raise their voice.

## Anti-references

- Generic SaaS: gradient cards, hero metrics with a big number and a small label, violet-to-blue accents, identical card grids, soft shadows everywhere.
- Observability walls in the Grafana or Datadog style: dense dark dashboards of neon charts where nothing stands out.
- ITSM tools in the ServiceNow or Jira style: heavy forms, grey administrative screens, process before information.

## Design Principles

1. **The answer first.** Every screen leads with what changed, where, when, and who is impacted; detail is one step away, never in the way.
2. **Calm until it matters.** Colour and emphasis are reserved for the present, the selection and user impact, so that an incident or an overlap stands out without searching.
3. **One way to say one thing.** An event type, a status or a priority always looks the same, on every page and in Slack.
4. **Fast for the expert.** Keyboard, filters kept in the URL, dense tables; no step that only exists to explain the interface.
5. **Trust through rigour.** Exact times, durations and versions in a monospaced face, an audit trail for every change, no rounding that hides facts.

## Accessibility & Inclusion

Both themes (Cyanotype dark, mission paper light) must keep text at a 4.5:1 contrast ratio or better. Animations stop under `prefers-reduced-motion`. Status and type are never told by colour alone: stamps carry a label and event types an icon. The interface is in English.
