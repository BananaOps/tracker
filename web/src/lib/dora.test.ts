import { describe, expect, it } from 'vitest'
import { Environment, EventType, Priority, Status, type Event, type EventAttributes } from '../types/api'
import { doraMetrics, failureLevel, formatFrequency, frequencyLevel, restoreLevel } from './dora'

const at = (hours: number) => new Date(Date.parse('2026-12-01T00:00:00Z') + hours * 3_600_000).toISOString()
const event = (attributes: Partial<EventAttributes>): Event => ({
  title: 'e',
  attributes: { message: '', source: '', service: 'api', type: EventType.DEPLOYMENT, priority: Priority.P3, status: Status.SUCCESS, environment: Environment.PRODUCTION, startDate: at(0), ...attributes },
})

describe('doraMetrics', () => {
  it('counts production deployments per day', () => {
    const m = doraMetrics([event({}), event({}), event({ environment: Environment.UAT }), event({ type: EventType.OPERATION })], 7)
    expect(m.deployments).toBe(2)
    expect(m.frequency).toBeCloseTo(2 / 7)
  })

  it('puts down to a deployment its failure, or an incident on its service within a day', () => {
    const m = doraMetrics([
      event({ status: Status.FAILURE }),
      event({ startDate: at(10) }),
      event({ type: EventType.INCIDENT, status: Status.OPEN, startDate: at(20) }),
      event({ service: 'web', startDate: at(10) }),
      event({ startDate: at(100) }),
      event({ status: Status.IN_PROGRESS }),
    ], 30)
    // The failure, and the deployment of api at 10 h followed by an incident at 20 h.
    expect(m.failedChanges).toBe(2)
    // Out of the four finished ones.
    expect(m.changeFailureRate).toBe(50)
  })

  it('takes the median time to resolve production incidents', () => {
    const incident = (hours: number, environment = Environment.PRODUCTION) => event({ type: EventType.INCIDENT, status: Status.CLOSE, environment, endDate: at(hours) })
    expect(doraMetrics([incident(1), incident(3), incident(8), incident(100, Environment.UAT)], 7).timeToRestore).toBe(3 * 3_600_000)
  })

  it('has nothing to rate without data', () => {
    expect(doraMetrics([], 7)).toEqual({ frequency: 0, deployments: 0, changeFailureRate: null, failedChanges: 0, timeToRestore: null })
  })
})

describe('levels', () => {
  it('follows the bands of the DORA reports', () => {
    expect([frequencyLevel(2), frequencyLevel(0.5), frequencyLevel(0.1), frequencyLevel(0.01), frequencyLevel(0)]).toEqual(['Elite', 'High', 'Medium', 'Low', null])
    expect([failureLevel(4), failureLevel(10), failureLevel(12), failureLevel(40)]).toEqual(['Elite', 'High', 'Medium', 'Low'])
    expect([restoreLevel(30 * 60_000), restoreLevel(5 * 3_600_000), restoreLevel(3 * 86_400_000), restoreLevel(9 * 86_400_000)]).toEqual(['Elite', 'High', 'Medium', 'Low'])
  })

  it('writes the frequency in the largest unit that reaches one', () => {
    expect([formatFrequency(3.2), formatFrequency(0.5), formatFrequency(0.05)]).toEqual(['3.2 per day', '3.5 per week', '1.5 per month'])
  })
})
