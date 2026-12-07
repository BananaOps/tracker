import { toEnvTier, toPriorityLevel, toStatusFamily, EVENT_TYPES, toTypeKey } from './status'

// Token colours of a selected ChipSelect option, matching the stamps.

export interface ChipVisual {
  bg: string
  text: string
  border: string
}

type ApiValue = string | number | undefined

export function getStatusVisual(status?: ApiValue): ChipVisual {
  const family = toStatusFamily(status)
  if (family === 'info') return { bg: 'var(--raised)', text: 'var(--ink-2)', border: 'var(--ink-2)' }
  const color = `var(--status-${family})`
  return { bg: `var(--status-${family}-wash)`, text: color, border: color }
}

export function getEnvVisual(env?: ApiValue): ChipVisual {
  return toEnvTier(env) === 'prod'
    ? { bg: 'var(--prod)', text: 'var(--on-prod)', border: 'var(--prod)' }
    : { bg: 'var(--selected)', text: 'var(--ink)', border: 'var(--ink-2)' }
}

export function getPriorityVisual(priority?: ApiValue): ChipVisual {
  const level = toPriorityLevel(priority)
  if (level === 1) return { bg: 'var(--critical)', text: 'var(--on-critical)', border: 'var(--critical)' }
  if (level === 2) return { bg: 'var(--impact-wash)', text: 'var(--impact)', border: 'var(--impact-line)' }
  return { bg: 'var(--selected)', text: 'var(--ink)', border: 'var(--ink-2)' }
}

export function getTypeVisual(type?: ApiValue): ChipVisual {
  const { color } = EVENT_TYPES[toTypeKey(type)]
  return { bg: `color-mix(in srgb, ${color} 16%, transparent)`, text: color, border: color }
}
