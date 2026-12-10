import { describe, expect, it } from 'vitest'
import { MAX_OCCURRENCES, occurrences } from './recurrence'

describe('occurrences', () => {
  it('repeats up to the last day, included, at the same hour', () => {
    const list = occurrences(new Date(2026, 2, 15, 9), new Date(2026, 2, 15, 10), 1, '2026-04-05')
    expect(list.map(({ start }) => [start.getMonth() + 1, start.getDate(), start.getHours()])).toEqual([[3, 15, 9], [3, 22, 9], [3, 29, 9], [4, 5, 9]])
    expect(list[2].end!.getHours()).toBe(10)
  })

  it('stops after too many, and gives nothing for a past date', () => {
    expect(occurrences(new Date(2026, 0, 1), undefined, 1, '2099-01-01')).toHaveLength(MAX_OCCURRENCES + 1)
    expect(occurrences(new Date(2026, 0, 2), undefined, 1, '2026-01-01')).toEqual([])
  })
})
