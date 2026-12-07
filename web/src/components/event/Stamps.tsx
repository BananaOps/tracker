import type { HTMLAttributes } from 'react'
import { getEnvironmentLabel, getPriorityLabel, getStatusLabel } from '@/lib/eventUtils'
import { toEnvTier, toPriorityLevel, toStatusFamily, type EnvTier, type StatusFamily } from '@/lib/status'
import { cn } from '@/lib/utils'

/** Base of every badge: a rubber stamp, uppercase mono in a 22 px frame. */
export function Stamp({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn('inline-flex h-[22px] items-center gap-[5px] whitespace-nowrap border border-current px-[7px] text-stamp', className)}
      {...props}
    />
  )
}

function Glyph({ d, size = 11, width = 2.8, className }: { d: string; size?: number; width?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cn('shrink-0', className)}>
      <path d={d} />
    </svg>
  )
}

const FAMILY: Record<StatusFamily, { className: string; d: string }> = {
  plan: { className: 'bg-status-plan-wash text-status-plan', d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2' },
  run: { className: 'bg-status-run-wash text-status-run', d: 'M21 12a9 9 0 1 1-9-9' },
  ok: { className: 'bg-status-ok-wash text-status-ok', d: 'M5 12.5l4.5 4.5L19 7.5' },
  warn: { className: 'bg-status-warn-wash text-status-warn', d: 'M12 6v8M12 18h.01' },
  fail: { className: 'bg-status-fail-wash text-status-fail', d: 'M7 7l10 10M17 7 7 17' },
  info: { className: 'text-ink-2', d: 'M12 11v6M12 7h.01' },
}

export function StatusStamp({ status, className }: { status?: string | number; className?: string }) {
  const family = toStatusFamily(status)
  return (
    <Stamp className={cn(FAMILY[family].className, className)}>
      <Glyph d={FAMILY[family].d} className={family === 'run' ? 'animate-spin' : undefined} />
      {getStatusLabel(status)}
    </Stamp>
  )
}

const PRIORITY = {
  1: { className: 'border-critical bg-critical text-on-critical', d: 'M6 14l6-6 6 6M6 20l6-6 6 6', long: 'Critical' },
  2: { className: 'border-impact-line bg-impact-wash text-impact', d: 'M6 15l6-6 6 6', long: 'High' },
  3: { className: 'border-neutral-wash bg-neutral-wash text-ink', d: 'M6 12h12', long: 'Medium' },
  4: { className: 'border-rule-strong text-ink-2', d: 'M6 9l6 6 6-6', long: 'Low' },
  5: { className: 'border-dashed border-rule-strong text-muted', d: 'M6 4l6 6 6-6M6 10l6 6 6-6', long: 'Minimal' },
} as const

/** P1 and P2 are stamped; `quiet` writes the others as plain text, for lists. */
export function PriorityStamp({ priority, quiet, long }: { priority?: string | number; quiet?: boolean; long?: boolean }) {
  const level = toPriorityLevel(priority)
  if (!level || (quiet && level > 2)) return <span className="text-data text-muted">{level ? getPriorityLabel(priority) : '—'}</span>
  const p = PRIORITY[level]
  return (
    <Stamp className={p.className}>
      <Glyph d={p.d} size={10} width={3} />
      {getPriorityLabel(priority)}
      {long && ` · ${p.long}`}
    </Stamp>
  )
}

const TIER: Record<EnvTier, string> = {
  prod: 'border-prod bg-prod text-on-prod',
  staging: 'border-ink-2 text-ink',
  dev: 'border-dashed border-rule-strong text-muted',
}

/** `quiet` stamps production only and writes the others as plain text, for lists. */
export function EnvStamp({ env, quiet }: { env?: string | number; quiet?: boolean }) {
  if (env === undefined || env === null || env === '') return <span className="text-small text-muted">—</span>
  const tier = toEnvTier(env)
  const label = getEnvironmentLabel(env)
  if (quiet && tier !== 'prod') return <span className="text-small text-ink-2">{label}</span>
  return <Stamp className={TIER[tier]}>{label}</Stamp>
}

export function ImpactIcon({ size = 13, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cn('shrink-0', className)}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.5-3.5 3.2-5.5 6.5-5.5s6 2 6.5 5.5M19 4l-2 4.5h3.5L18 14" />
    </svg>
  )
}

/** Users are affected. `compact` keeps the icon and names it for screen readers. */
export function ImpactMark({ compact }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-bold text-impact" title={compact ? 'User impact' : undefined}>
      <ImpactIcon />
      <span className={compact ? 'sr-only' : undefined}>User impact</span>
    </span>
  )
}
