import { describe, expect, it } from 'vitest'
import { EventType, Priority, Status, type Event } from '../types/api'
import { cropDay, layoutBars, toBar } from './streamline'

const at = (hour: number, minute = 0) => new Date(2026, 11, 7, hour, minute)
const event = (status: Status, start: Date, end?: Date): Event => ({
  title: 'e',
  attributes: { message: '', source: '', service: 'api', type: EventType.DEPLOYMENT, priority: Priority.P3, status, startDate: start.toISOString(), endDate: end?.toISOString() },
})

describe('streamline', () => {
  it('splits a running bar between what is done and what is planned', () => {
    expect(toBar(event(Status.IN_PROGRESS, at(14), at(15)), at(14, 20))).toMatchObject({ end: at(14, 20), planned: at(15) })
    expect(toBar(event(Status.SUCCESS, at(10), at(11)), at(14, 20))).toMatchObject({ start: at(10), end: at(11) })
  })

  it('stacks overlapping bars and reuses free tracks', () => {
    const bars = [[10, 12], [11, 13], [12, 14]].map(([a, b]) => ({ event: event(Status.DONE, at(a), at(b)), start: at(a), end: at(b) }))
    expect(layoutBars(bars, 0).map((bar) => bar.track)).toEqual([0, 1, 0])
  })

  it('crops a day to the hours in use, within the day', () => {
    const next = new Date(2026, 11, 8)
    expect(cropDay(at(0), at(23, 59), [at(9, 10), at(17, 5)])).toEqual({ start: at(9), end: at(18) })
    expect(cropDay(at(0), at(23, 59), [at(22, 30)])).toEqual({ start: at(18), end: next })
    expect(cropDay(at(0), at(23, 59), [])).toEqual({ start: at(0), end: next })
  })
})
