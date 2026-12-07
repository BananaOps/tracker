import { describe, expect, it } from 'vitest'
import { Environment, EventType, Priority, Status, type Event, type EventAttributes } from '../types/api'
import { periodMetrics, serviceActivity } from './insights'

const event = (attributes: Partial<EventAttributes>): Event => ({
  title: 'e',
  attributes: { message: '', source: '', service: 'api', type: EventType.DEPLOYMENT, priority: Priority.P3, status: Status.SUCCESS, startDate: '2026-12-07T10:00:00Z', ...attributes },
})

describe('periodMetrics', () => {
  it('rates finished deployments only', () => {
    const metrics = periodMetrics([event({}), event({}), event({ status: Status.FAILURE }), event({ status: Status.PLANNED })])
    expect(metrics.deployments).toBe(4)
    expect(metrics.successRate).toBeCloseTo(66.7, 1)
  })

  it('takes the median resolution of closed incidents', () => {
    const incident = (minutes: number, status = Status.CLOSE) =>
      event({ type: EventType.INCIDENT, status, endDate: new Date(Date.parse('2026-12-07T10:00:00Z') + minutes * 60_000).toISOString() })
    expect(periodMetrics([incident(10), incident(20), incident(90), incident(500, Status.OPEN)]).resolution).toBe(20 * 60_000)
  })

  it('has no rate nor resolution without data', () => {
    expect(periodMetrics([])).toEqual({ deployments: 0, successRate: null, resolution: null, productionChanges: 0 })
  })

  it('counts production deployments and operations', () => {
    const production = { environment: Environment.PRODUCTION }
    expect(periodMetrics([event(production), event({ ...production, type: EventType.DRIFT }), event({ environment: Environment.UAT })]).productionChanges).toBe(1)
  })
})

it('ranks services by activity', () => {
  const ranked = serviceActivity([event({ service: 'a' }), event({ service: 'b', status: Status.ERROR }), event({ service: 'b', type: EventType.INCIDENT })])
  expect(ranked.map(({ name, failures, incidents }) => [name, failures, incidents])).toEqual([['b', 1, 1], ['a', 0, 0]])
})
