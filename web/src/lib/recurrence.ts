import { addWeeks } from 'date-fns'

/** More than this is a mistake in the end date. */
export const MAX_OCCURRENCES = 100

/**
 * The dates of an event repeated every few weeks, up to the end of the `until`
 * day. The hour stays the same across daylight saving changes.
 */
export function occurrences(start: Date, end: Date | undefined, weeks: number, until: string): { start: Date; end?: Date }[] {
  const last = new Date(`${until}T23:59:59`)
  const out: { start: Date; end?: Date }[] = []
  for (let i = 0; i <= MAX_OCCURRENCES; i++) {
    const next = addWeeks(start, i * weeks)
    if (!(next <= last)) break
    out.push({ start: next, end: end && addWeeks(end, i * weeks) })
  }
  return out
}
