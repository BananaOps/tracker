import { describe, expect, it } from 'vitest'
import type { Freeze } from './api'
import { covers, overlaps } from './freezes'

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
