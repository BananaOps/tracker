import { EventType, type Event } from '../types/api'
import { eventStart, eventWindow } from './events'
import { toEnvTier, toStatusFamily } from './status'

/** An incident on a service this soon after one of its deployments is put down to it. */
export const BLAME_WINDOW = 24 * 3_600_000
const HOUR = 3_600_000
const DAY = 24 * HOUR

export type DoraLevel = 'Elite' | 'High' | 'Medium' | 'Low'

export interface DoraMetrics {
  /** Production deployments per day over the period. */
  frequency: number
  deployments: number
  /** Production deployments that failed, or were followed by an incident, over the finished ones, in percent. */
  changeFailureRate: number | null
  failedChanges: number
  /** Median time to resolve a production incident, in ms. */
  timeToRestore: number | null
}

const median = (values: number[]) => {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

const inProduction = (event: Event) => toEnvTier(event.attributes.environment) === 'prod'

/**
 * Three of the four DORA keys, on production. The lead time for changes is
 * left out: Tracker does not know when the code was committed.
 */
export function doraMetrics(events: Event[], days: number): DoraMetrics {
  const production = events.filter(inProduction)
  const deployments = production.filter((event) => event.attributes.type === EventType.DEPLOYMENT)
  const incidents = production.filter((event) => event.attributes.type === EventType.INCIDENT)

  const finished = deployments.filter((event) => ['ok', 'fail'].includes(toStatusFamily(event.attributes.status)))
  const failed = finished.filter((deployment) => {
    if (toStatusFamily(deployment.attributes.status) === 'fail') return true
    const at = eventStart(deployment)?.getTime()
    return at !== undefined && incidents.some((incident) => {
      const start = eventStart(incident)?.getTime()
      return incident.attributes.service === deployment.attributes.service && start !== undefined && start >= at && start - at <= BLAME_WINDOW
    })
  })

  const restores = incidents.flatMap((incident) => {
    if (toStatusFamily(incident.attributes.status) !== 'ok') return []
    const span = eventWindow(incident)
    return span && span.end > span.start ? [span.end.getTime() - span.start.getTime()] : []
  })

  return {
    frequency: days > 0 ? deployments.length / days : 0,
    deployments: deployments.length,
    changeFailureRate: finished.length ? (failed.length / finished.length) * 100 : null,
    failedChanges: failed.length,
    timeToRestore: median(restores),
  }
}

// The bands of the DORA reports.
export const frequencyLevel = (perDay: number): DoraLevel | null =>
  perDay === 0 ? null : perDay >= 1 ? 'Elite' : perDay >= 1 / 7 ? 'High' : perDay >= 1 / 30 ? 'Medium' : 'Low'

export const failureLevel = (percent: number | null): DoraLevel | null =>
  percent === null ? null : percent <= 5 ? 'Elite' : percent <= 10 ? 'High' : percent <= 15 ? 'Medium' : 'Low'

export const restoreLevel = (ms: number | null): DoraLevel | null =>
  ms === null ? null : ms < HOUR ? 'Elite' : ms < DAY ? 'High' : ms < 7 * DAY ? 'Medium' : 'Low'

/** "3.2 per day", "4 per week", "2 per month". */
export function formatFrequency(perDay: number): string {
  const round = (n: number) => (n >= 10 ? Math.round(n).toString() : n.toFixed(1).replace(/\.0$/, ''))
  if (perDay >= 1) return `${round(perDay)} per day`
  if (perDay * 7 >= 1) return `${round(perDay * 7)} per week`
  return `${round(perDay * 30)} per month`
}
