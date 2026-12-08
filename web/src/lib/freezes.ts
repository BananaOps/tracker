import type { Freeze } from './api'

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** Whether a freeze concerns a service in an environment. No list means all. */
export const covers = (freeze: Freeze, service?: string, environment?: string) =>
  (!freeze.services?.length || (!!service && freeze.services.includes(service))) &&
  (!freeze.environments?.length || (!!environment && freeze.environments.some((env) => same(env, environment))))

/** Whether a freeze is in force at some point between two dates. */
export const overlaps = (freeze: Freeze, start: Date, end: Date = start) =>
  new Date(freeze.startsAt) <= end && new Date(freeze.endsAt) > start

/** Strict freezes first. */
export const strictFirst = (a: Freeze, b: Freeze) => Number(b.strict) - Number(a.strict)
