import type { Event } from '../types/api'
import { EVENT_TYPES, TYPE_KEYS, toTypeKey, type TypeKey } from './status'

// Labels of the API enums, accepted by name (any case) or by proto number.

type ApiValue = string | number | null | undefined
const norm = (value: ApiValue) => String(value ?? '').toLowerCase()

export const getEventTypeLabel = (type: ApiValue) => {
  const k = norm(type)
  return TYPE_KEYS.includes(k as TypeKey) || ['1', '2', '3', '4', '5'].includes(k) ? EVENT_TYPES[toTypeKey(k)].label : 'Event'
}

const ENVIRONMENTS: [name: string, label: string][] = [
  ['development', 'Development'],
  ['integration', 'Integration'],
  ['tnr', 'TNR'],
  ['uat', 'UAT'],
  ['recette', 'Recette'],
  ['preproduction', 'Pre-production'],
  ['production', 'Production'],
  ['mco', 'MCO'],
]

const STATUSES: [name: string, label: string][] = [
  ['start', 'Started'],
  ['failure', 'Failed'],
  ['success', 'Success'],
  ['warning', 'Warning'],
  ['error', 'Error'],
  ['snapshot', 'Snapshot'],
  ['user_update', 'Update'],
  ['recommendation', 'Recommendation'],
  ['open', 'Open'],
  ['close', 'Closed'],
  ['done', 'Done'],
  ['in_progress', 'In progress'],
  ['planned', 'Planned'],
  ['waiting_approval', 'Waiting approval'],
]

// Proto numbers are the positions, from 1.
const lookup = (table: [string, string][], value: ApiValue) =>
  table.find(([name], i) => name === norm(value) || String(i + 1) === norm(value))?.[1]

export const getEnvironmentLabel = (env?: ApiValue) => (env ? lookup(ENVIRONMENTS, env) ?? 'Environment' : null)

export const getPriorityLabel = (priority?: ApiValue) => {
  const level = norm(priority).replace(/^p/, '')
  return /^[1-5]$/.test(level) ? `P${level}` : 'P?'
}

export const getStatusLabel = (status?: ApiValue) =>
  norm(status) === 'recommandation' ? 'Recommendation' : lookup(STATUSES, status) ?? 'Unknown'

// Vérifier si un événement a été approuvé
export const isEventApproved = (event: Pick<Event, 'changelog'>): boolean =>
  event.changelog?.some((entry) => String(entry.changeType).toLowerCase() === 'approved') || false
