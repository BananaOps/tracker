import { addDays, addHours, startOfHour } from 'date-fns'
import type { Event } from '../types/api'
import { eventWindow, isInFlight, isRunning } from './events'
import { toTypeKey } from './status'

export interface Bar {
  event: Event
  start: Date
  /** What has been done: up to now while the event runs. */
  end: Date
  /** Planned end, when it is still ahead of a running event. */
  planned?: Date
  track: number
}

/** The bar of an event. A stale running status no longer stretches it to now. */
export function toBar(event: Event, now: Date): Omit<Bar, 'track'> | null {
  const span = eventWindow(event)
  if (!span) return null
  const live = isInFlight(event, now) || (toTypeKey(event.attributes.type) === 'incident' && isRunning(event, now))
  if (!live) return { event, ...span }
  return { event, start: span.start, end: now, planned: span.end > now ? span.end : undefined }
}

/** Puts overlapping bars on separate tracks. `minMs` is the width under which a bar is not drawn narrower. */
export function layoutBars(bars: Omit<Bar, 'track'>[], minMs: number): Bar[] {
  const ends: number[] = []
  return [...bars]
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .map((bar) => {
      const start = bar.start.getTime()
      const end = Math.max((bar.planned ?? bar.end).getTime(), start + minMs)
      let track = ends.findIndex((free) => free <= start)
      if (track === -1) track = ends.length
      ends[track] = end
      return { ...bar, track }
    })
}

/** Zooms a day on the hours in use, six at least. */
export function cropDay(dayStart: Date, dayEnd: Date, dates: Date[]): { start: Date; end: Date } {
  const inside = dates.filter((date) => date >= dayStart && date <= dayEnd).map((date) => date.getTime())
  if (inside.length === 0) return { start: dayStart, end: addDays(dayStart, 1) }
  const limit = addDays(dayStart, 1)
  let start = startOfHour(Math.min(...inside))
  let end = addHours(startOfHour(Math.max(...inside)), 1)
  while (end.getTime() - start.getTime() < 6 * 3_600_000) {
    if (end < limit) end = addHours(end, 1)
    else start = addHours(start, -1)
  }
  return { start, end: end > limit ? limit : end }
}
