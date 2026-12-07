import { describe, expect, it } from 'vitest'
import { Environment, EventType, Priority, Status, type Event, type EventAttributes } from '../types/api'
import { emptyFilters, findConflicts, formatDuration, hasOngoingImpact, initials, isInFlight, matchesFilters } from './events'

const at = (time: string) => `2026-12-07T${time}:00Z`
const now = new Date(at('14:14'))

function event(title: string, attributes: Partial<EventAttributes>): Event {
  return {
    title,
    attributes: {
      message: '',
      source: 'test',
      type: EventType.DEPLOYMENT,
      priority: Priority.P3,
      service: 'api',
      status: Status.IN_PROGRESS,
      environment: Environment.PRODUCTION,
      ...attributes,
    },
    metadata: { id: title, createdAt: at('08:00') },
  }
}

describe('findConflicts', () => {
  const a = event('a', { startDate: at('10:00'), endDate: at('11:00') })
  const b = event('b', { startDate: at('10:30'), endDate: at('12:00') })
  const other = event('other', { startDate: at('10:45'), endDate: at('10:50'), service: 'web' })
  const uat = event('uat', { startDate: at('10:00'), endDate: at('12:00'), environment: Environment.UAT })

  it('pairs events of the same service and environment', () => {
    const conflicts = findConflicts([b, other, uat, a])
    expect(conflicts.map((c) => [c.a.title, c.b.title])).toEqual([['a', 'b']])
    expect(conflicts[0].start).toEqual(new Date(at('10:30')))
    expect(conflicts[0].end).toEqual(new Date(at('11:00')))
  })

  it('ignores the service in environment mode', () => {
    expect(findConflicts([a, b, other, uat], 'environment')).toHaveLength(3)
  })
})

describe('what is happening now', () => {
  it('keeps running deployments and operations in flight', () => {
    expect(isInFlight(event('x', { startDate: at('14:00') }), now)).toBe(true)
    expect(isInFlight(event('x', { startDate: at('15:00') }), now)).toBe(false)
    expect(isInFlight(event('x', { startDate: at('14:00'), type: EventType.INCIDENT }), now)).toBe(false)
    expect(isInFlight(event('x', { startDate: '2026-12-01T10:00:00Z' }), now)).toBe(false)
  })

  it('reports an impact until the event ends, and an incident until it is closed', () => {
    const past = { impact: true, startDate: at('13:00'), endDate: at('13:30') }
    expect(hasOngoingImpact(event('x', { impact: true, startDate: at('14:00') }), now)).toBe(true)
    expect(hasOngoingImpact(event('x', past), now)).toBe(false)
    expect(hasOngoingImpact(event('x', { ...past, type: EventType.INCIDENT, status: Status.OPEN }), now)).toBe(true)
    expect(hasOngoingImpact(event('x', { ...past, type: EventType.INCIDENT, status: Status.CLOSE }), now)).toBe(false)
  })
})

describe('matchesFilters', () => {
  const e = event('Checkout v2', { owner: 'lea' })

  it('combines filters and free text', () => {
    expect(matchesFilters(e, { ...emptyFilters(), status: ['run'], environment: ['production'] }, 'check')).toBe(true)
    expect(matchesFilters(e, { ...emptyFilters(), status: ['ok'] })).toBe(false)
    expect(matchesFilters(e, { ...emptyFilters(), status: ['ok'] }, '', 'status')).toBe(true)
    expect(matchesFilters(e, emptyFilters(), 'nothing')).toBe(false)
  })
})

describe('formatting', () => {
  it('writes durations', () => {
    expect([12, 65, 60 * 26].map((m) => formatDuration(m * 60_000))).toEqual(['12 min', '1 h 05', '1 d 2 h'])
  })

  it('writes initials', () => {
    expect(['Léa Martin', 'john.doe@corp.com', undefined].map(initials)).toEqual(['LM', 'JD', '?'])
  })
})
