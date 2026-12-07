import { describe, expect, it } from 'vitest'
import { EventType, Status } from '@/types/api'
import { toEnvTier, toPriorityLevel, toStatusFamily, toTypeKey } from './status'

describe('toStatusFamily', () => {
  it.each([
    [Status.PLANNED, 'plan'],
    [Status.WAITING_APPROVAL, 'plan'],
    [Status.START, 'run'],
    [Status.IN_PROGRESS, 'run'],
    [Status.OPEN, 'run'],
    [Status.SUCCESS, 'ok'],
    [Status.DONE, 'ok'],
    [Status.CLOSE, 'ok'],
    [Status.WARNING, 'warn'],
    [Status.FAILURE, 'fail'],
    [Status.ERROR, 'fail'],
    [Status.SNAPSHOT, 'info'],
    [Status.USER_UPDATE, 'info'],
    ['recommandation', 'info'], // proto spelling
    ['FAILURE', 'fail'],
    [12, 'run'],
    [undefined, 'info'],
  ])('maps %s to %s', (api, family) => {
    expect(toStatusFamily(api)).toBe(family)
  })
})

describe('toTypeKey', () => {
  it('accepts names and numbers, and falls back to operation', () => {
    expect(toTypeKey(EventType.RPA_USAGE)).toBe('rpa_usage')
    expect(toTypeKey('4')).toBe('incident')
    expect(toTypeKey('TYPE_UNSPECIFIED')).toBe('operation')
    expect(toTypeKey(undefined)).toBe('operation')
  })
})

describe('tiers', () => {
  it('ranks environments', () => {
    expect(['production', 'MCO', 'uat', 'integration', 7].map(toEnvTier)).toEqual(['prod', 'prod', 'staging', 'dev', 'prod'])
  })

  it('reads priority levels', () => {
    expect(['p1', 'P3', '5', '', undefined, 'PRIORITY_UNSPECIFIED'].map(toPriorityLevel)).toEqual([1, 3, 5, null, null, null])
  })
})
