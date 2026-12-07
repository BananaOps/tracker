import { EventType, Status, type Event } from '../types/api'
import { eventWindow } from './events'
import { toEnvTier, toStatusFamily, toTypeKey } from './status'

export interface PeriodMetrics {
  deployments: number
  /** Successful deployments over finished ones, in percent; null when none finished. */
  successRate: number | null
  /** Median time from start to end of the closed incidents, in ms; null when unknown. */
  resolution: number | null
  productionChanges: number
}

const median = (values: number[]) => {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

export function periodMetrics(events: Event[]): PeriodMetrics {
  const deployments = events.filter((event) => event.attributes.type === EventType.DEPLOYMENT)
  const succeeded = deployments.filter((event) => toStatusFamily(event.attributes.status) === 'ok').length
  const failed = deployments.filter((event) => toStatusFamily(event.attributes.status) === 'fail').length
  const resolutions = events.flatMap((event) => {
    if (event.attributes.type !== EventType.INCIDENT || toStatusFamily(event.attributes.status) !== 'ok') return []
    const span = eventWindow(event)
    return span && span.end > span.start ? [span.end.getTime() - span.start.getTime()] : []
  })
  return {
    deployments: deployments.length,
    successRate: succeeded + failed > 0 ? (succeeded / (succeeded + failed)) * 100 : null,
    resolution: median(resolutions),
    productionChanges: events.filter((event) => ['deployment', 'operation'].includes(toTypeKey(event.attributes.type)) && toEnvTier(event.attributes.environment) === 'prod').length,
  }
}

export interface ServiceActivity {
  name: string
  events: Event[]
  failures: number
  incidents: number
}

export function serviceActivity(events: Event[]): ServiceActivity[] {
  const services = new Map<string, ServiceActivity>()
  for (const event of events) {
    const name = event.attributes.service || 'Unspecified'
    const entry = services.get(name) ?? { name, events: [], failures: 0, incidents: 0 }
    entry.events.push(event)
    if (event.attributes.status === Status.FAILURE || event.attributes.status === Status.ERROR) entry.failures += 1
    if (event.attributes.type === EventType.INCIDENT) entry.incidents += 1
    services.set(name, entry)
  }
  return [...services.values()].sort((a, b) => b.events.length - a.events.length)
}
