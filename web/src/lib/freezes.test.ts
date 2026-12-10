import { describe, expect, it } from 'vitest'
import type { Freeze } from './api'
import { covers, overlaps, periodIn, repetition } from './freezes'

const freeze: Freeze = { id: '1', title: 'Holidays', strict: true, startsAt: '2026-12-20T00:00:00Z', endsAt: '2027-01-03T00:00:00Z' }

describe('freezes', () => {
  it('covers everything without a list', () => {
    expect(covers(freeze, 'checkout', 'production')).toBe(true)
    expect(covers(freeze)).toBe(true)
  })

  it('matches services exactly and environments whatever their case', () => {
    const some = { ...freeze, services: ['checkout'], environments: ['UAT'] }
    expect(covers(some, 'checkout', 'uat')).toBe(true)
    expect(covers(some, 'billing', 'uat')).toBe(false)
    expect(covers(some, 'checkout', 'production')).toBe(false)
  })

  it('ends at its end date', () => {
    expect(overlaps(freeze, new Date('2027-01-02T23:59:00Z'))).toBe(true)
    expect(overlaps(freeze, new Date('2027-01-03T00:00:00Z'))).toBe(false)
    expect(overlaps(freeze, new Date('2026-12-19T00:00:00Z'), new Date('2026-12-21T00:00:00Z'))).toBe(true)
  })
})

describe('repeated freezes', () => {
  // Fridays 16:00 to Mondays 08:00, local time, from 6 March 2026.
  const weekly: Freeze = { id: '2', title: 'Weekend', strict: true, startsAt: new Date(2026, 2, 6, 16).toISOString(), endsAt: new Date(2026, 2, 9, 8).toISOString(), repeatWeeks: 1 }

  it('comes back every week at the same hours', () => {
    const p = periodIn(weekly, new Date(2026, 3, 4, 10))
    expect(p?.start).toEqual(new Date(2026, 3, 3, 16))
    expect(p?.end).toEqual(new Date(2026, 3, 6, 8))
    expect(overlaps(weekly, new Date(2026, 3, 8, 10))).toBe(false)
    expect(overlaps(weekly, new Date(2026, 2, 1))).toBe(false)
  })

  it('stops after its last day, and every 2 weeks skips one', () => {
    expect(overlaps({ ...weekly, repeatUntil: new Date(2026, 2, 31).toISOString() }, new Date(2026, 3, 4, 10))).toBe(false)
    const fortnight = { ...weekly, repeatWeeks: 2 }
    expect(overlaps(fortnight, new Date(2026, 2, 21, 10))).toBe(true)
    expect(overlaps(fortnight, new Date(2026, 2, 14, 10))).toBe(false)
    expect(repetition(fortnight)).toBe('Every 2 weeks')
  })
})
