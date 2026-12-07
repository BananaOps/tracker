import { Environment, EventType, Priority, Status } from '@/types/api'

/*
 * How the API enums read in the design system: six status families, three
 * environment tiers, one colour per event type. Values are accepted by name,
 * in any case, or by proto number.
 */

/** The six status families, drawn by StatusStamp. */
export type StatusFamily = 'plan' | 'run' | 'ok' | 'warn' | 'fail' | 'info'

export const STATUS_FAMILIES: { value: StatusFamily; label: string }[] = [
  { value: 'plan', label: 'Planned' },
  { value: 'run', label: 'In progress' },
  { value: 'ok', label: 'Successful' },
  { value: 'warn', label: 'Warning' },
  { value: 'fail', label: 'Failed' },
  { value: 'info', label: 'Info' },
]

const STATUS_MAP: Record<string, StatusFamily> = {
  [Status.PLANNED]: 'plan',
  [Status.WAITING_APPROVAL]: 'plan',
  [Status.START]: 'run',
  [Status.IN_PROGRESS]: 'run',
  [Status.OPEN]: 'run',
  [Status.SUCCESS]: 'ok',
  [Status.DONE]: 'ok',
  [Status.CLOSE]: 'ok',
  [Status.WARNING]: 'warn',
  [Status.FAILURE]: 'fail',
  [Status.ERROR]: 'fail',
  '1': 'run',
  '2': 'fail',
  '3': 'ok',
  '4': 'warn',
  '5': 'fail',
  '9': 'run',
  '10': 'ok',
  '11': 'ok',
  '12': 'run',
  '13': 'plan',
  '14': 'plan',
}

type ApiValue = string | number | null | undefined

const key = (value: ApiValue) => String(value ?? '').toLowerCase()

/** Snapshots, updates, recommendations and unknown statuses read as info. */
export function toStatusFamily(status: ApiValue): StatusFamily {
  return STATUS_MAP[key(status)] ?? 'info'
}

export type TypeKey = `${EventType}`

const TYPE_BY_NUMBER: Record<string, TypeKey> = {
  '1': 'deployment',
  '2': 'operation',
  '3': 'drift',
  '4': 'incident',
  '5': 'rpa_usage',
}

/** The event types in chart order, with their utilities and their series colour. */
export const EVENT_TYPES: Record<TypeKey, { label: string; plural: string; text: string; tint: string; color: string; series: string }> = {
  deployment: { label: 'Deployment', plural: 'Deployments', text: 'text-type-deployment', tint: 'bg-type-deployment/16', color: 'var(--type-deployment)', series: 'var(--chart-1)' },
  incident: { label: 'Incident', plural: 'Incidents', text: 'text-type-incident', tint: 'bg-type-incident/16', color: 'var(--type-incident)', series: 'var(--chart-2)' },
  drift: { label: 'Drift', plural: 'Drifts', text: 'text-type-drift', tint: 'bg-type-drift/16', color: 'var(--type-drift)', series: 'var(--chart-3)' },
  rpa_usage: { label: 'RPA usage', plural: 'RPA usage', text: 'text-type-rpa', tint: 'bg-type-rpa/16', color: 'var(--type-rpa)', series: 'var(--chart-4)' },
  operation: { label: 'Operation', plural: 'Operations', text: 'text-type-operation', tint: 'bg-type-operation/16', color: 'var(--type-operation)', series: 'var(--chart-5)' },
}

export const TYPE_KEYS = Object.keys(EVENT_TYPES) as TypeKey[]

/** An unknown or unspecified type reads as an operation. */
export function toTypeKey(type: ApiValue): TypeKey {
  const k = key(type)
  if (k in EVENT_TYPES) return k as TypeKey
  return TYPE_BY_NUMBER[k] ?? 'operation'
}

/** Production is a solid stamp, staging an outline, development a dashed one. */
export type EnvTier = 'prod' | 'staging' | 'dev'

const ENV_TIER: Record<string, EnvTier> = {
  [Environment.PRODUCTION]: 'prod',
  [Environment.MCO]: 'prod',
  [Environment.DEVELOPMENT]: 'dev',
  [Environment.INTEGRATION]: 'dev',
  '7': 'prod',
  '8': 'prod',
  '1': 'dev',
  '2': 'dev',
}

export function toEnvTier(env: ApiValue): EnvTier {
  return ENV_TIER[key(env)] ?? 'staging'
}

const PRIORITIES = Object.values(Priority) as string[]

/** The priority level, 1 to 5, or null when unspecified. */
export function toPriorityLevel(priority: ApiValue): 1 | 2 | 3 | 4 | 5 | null {
  const k = key(priority)
  const level = PRIORITIES.includes(k) ? Number(k.slice(1)) : Number(k)
  return level >= 1 && level <= 5 ? (level as 1 | 2 | 3 | 4 | 5) : null
}
