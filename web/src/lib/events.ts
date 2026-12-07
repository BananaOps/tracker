import { EventType, type Event } from '../types/api'
import { getEnvironmentLabel } from './eventUtils'
import { STATUS_FAMILIES, EVENT_TYPES, toStatusFamily, toTypeKey, type TypeKey } from './status'

const parse = (value?: string) => {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** The start of an event: its start date, or its creation when it has none. */
export const eventStart = (event: Event): Date | null => parse(event.attributes.startDate) ?? parse(event.metadata?.createdAt)

/** The planned or actual window. Without an end date, the event is a point in time. */
export function eventWindow(event: Event): { start: Date; end: Date } | null {
  const start = eventStart(event)
  if (!start) return null
  const end = parse(event.attributes.endDate)
  return { start, end: end && end > start ? end : start }
}

/** Under way: a running status, already started. */
export const isRunning = (event: Event, now: Date) => {
  const start = eventStart(event)
  return toStatusFamily(event.attributes.status) === 'run' && !!start && start <= now
}

/**
 * In flight: a deployment or an operation under way. Once its planned end is
 * more than a day old, a status nobody updated no longer counts.
 */
export const isInFlight = (event: Event, now: Date) => {
  const type = toTypeKey(event.attributes.type)
  if ((type !== 'deployment' && type !== 'operation') || !isRunning(event, now)) return false
  return now.getTime() - eventWindow(event)!.end.getTime() < 86_400_000
}

/** Users are affected right now: an impacting event under way and not past its end date. */
export const hasOngoingImpact = (event: Event, now: Date) => {
  if (!event.attributes.impact || !isRunning(event, now)) return false
  const end = parse(event.attributes.endDate)
  return event.attributes.type === EventType.INCIDENT || !end || end > now
}

export function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ${String(minutes % 60).padStart(2, '0')}`
  return `${Math.floor(hours / 24)} d ${hours % 24} h`
}

export interface Conflict {
  a: Event
  b: Event
  start: Date
  end: Date
}

export type ConflictMode = 'service' | 'environment'

/**
 * Pairs of events whose windows overlap in the same environment and, in
 * "service" mode, on the same service. Sorted by the start of the overlap.
 */
export function findConflicts(events: Event[], mode: ConflictMode = 'service'): Conflict[] {
  const rows = events
    .flatMap((event) => {
      const span = eventWindow(event)
      const env = String(event.attributes.environment ?? '').toLowerCase()
      const service = event.attributes.service
      if (!span || !env || (mode === 'service' && !service)) return []
      return [{ event, ...span, group: mode === 'service' ? `${env}|${service}` : env }]
    })
    .sort((x, y) => x.start.getTime() - y.start.getTime())

  const conflicts: Conflict[] = []
  rows.forEach((x, i) => {
    for (let j = i + 1; j < rows.length && rows[j].start <= x.end; j += 1) {
      const y = rows[j]
      if (y.group === x.group) conflicts.push({ a: x.event, b: y.event, start: y.start, end: x.end < y.end ? x.end : y.end })
    }
  })
  return conflicts.sort((x, y) => x.start.getTime() - y.start.getTime())
}

// ── Filters ──────────────────────────────────────────────────────────────────

export const FILTER_KEYS = ['type', 'status', 'environment', 'priority', 'service', 'owner', 'impact'] as const
export type FilterKey = (typeof FILTER_KEYS)[number]
export type EventFilters = Record<FilterKey, string[]>

export const FILTER_LABELS: Record<FilterKey, string> = {
  type: 'Type',
  status: 'Status',
  environment: 'Environment',
  priority: 'Priority',
  service: 'Service',
  owner: 'Owner',
  impact: 'Impact',
}

export const emptyFilters = (): EventFilters => ({ type: [], status: [], environment: [], priority: [], service: [], owner: [], impact: [] })

/** The value an event has for a filter, or '' when unspecified. Statuses filter by family. */
export function filterValue(event: Event, key: FilterKey): string {
  const a = event.attributes
  switch (key) {
    case 'type':
      return toTypeKey(a.type)
    case 'status':
      return toStatusFamily(a.status)
    case 'impact':
      return a.impact ? 'yes' : 'no'
    case 'environment':
    case 'priority': {
      const value = String(a[key] ?? '').toLowerCase()
      return value.endsWith('unspecified') ? '' : value
    }
    default:
      return a[key] ?? ''
  }
}

export function filterValueLabel(key: FilterKey, value: string): string {
  switch (key) {
    case 'type':
      return EVENT_TYPES[value as TypeKey]?.label ?? value
    case 'status':
      return STATUS_FAMILIES.find((f) => f.value === value)?.label ?? value
    case 'environment':
      return getEnvironmentLabel(value) ?? value
    case 'priority':
      return value.toUpperCase()
    case 'impact':
      return value === 'yes' ? 'User impact' : 'No impact'
    default:
      return value
  }
}

export function matchesFilters(event: Event, filters: EventFilters, query = '', skip?: FilterKey): boolean {
  for (const key of FILTER_KEYS) {
    if (key !== skip && filters[key].length > 0 && !filters[key].includes(filterValue(event, key))) return false
  }
  const q = query.trim().toLowerCase()
  if (!q) return true
  return [event.title, event.attributes.service, event.attributes.message].some((text) => text?.toLowerCase().includes(q))
}

// ── Counting ─────────────────────────────────────────────────────────────────

export type TypeCounts = Record<TypeKey, number>

export function countByType(events: Event[]): TypeCounts {
  const counts: TypeCounts = { deployment: 0, incident: 0, drift: 0, rpa_usage: 0, operation: 0 }
  for (const event of events) counts[toTypeKey(event.attributes.type)] += 1
  return counts
}

/** Initials of an owner written as a name, a login or an email address. */
export const initials = (name?: string) =>
  (name ?? '')
    .split('@')[0]
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('') || '?'
