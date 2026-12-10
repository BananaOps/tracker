import { addWeeks } from 'date-fns'
import type { Freeze } from './api'

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const WEEK = 7 * 86_400_000

/** Whether a freeze concerns a service in an environment. No list means all. */
export const covers = (freeze: Freeze, service?: string, environment?: string) =>
  (!freeze.services?.length || (!!service && freeze.services.includes(service))) &&
  (!freeze.environments?.length || (!!environment && freeze.environments.some((env) => same(env, environment))))

export interface Period { start: Date; end: Date }

/**
 * The period of a freeze in force at some point between two dates, the first
 * one for a repeated freeze. A repeated freeze keeps its hours in the zone of
 * the browser; the server, which decides, keeps them in the zone of the freeze.
 */
export function periodIn(freeze: Freeze, start: Date, end: Date = start): Period | undefined {
  const first = { start: new Date(freeze.startsAt), end: new Date(freeze.endsAt) }
  const weeks = freeze.repeatWeeks ?? 0
  const hits = (p: Period) => p.start <= end && p.end > start
  if (!weeks) return hits(first) ? first : undefined
  const until = freeze.repeatUntil ? new Date(freeze.repeatUntil) : undefined
  // Daylight saving moves a period by an hour at most: start one before.
  for (let k = Math.max(0, Math.floor((start.getTime() - first.end.getTime()) / (weeks * WEEK)) - 1); ; k++) {
    const p = { start: addWeeks(first.start, k * weeks), end: addWeeks(first.end, k * weeks) }
    if (p.start > end || (until && p.start > until)) return undefined
    if (hits(p)) return p
  }
}

/** Whether a freeze is in force at some point between two dates. */
export const overlaps = (freeze: Freeze, start: Date, end: Date = start) => !!periodIn(freeze, start, end)

/** Strict freezes first. */
export const strictFirst = (a: Freeze, b: Freeze) => Number(b.strict) - Number(a.strict)

/** "Every week", "Every 2 weeks", or nothing for a freeze that does not repeat. */
export const repetition = (freeze: Freeze) => (!freeze.repeatWeeks ? '' : freeze.repeatWeeks === 1 ? 'Every week' : `Every ${freeze.repeatWeeks} weeks`)
