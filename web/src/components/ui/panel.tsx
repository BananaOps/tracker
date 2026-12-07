import { useId, type HTMLAttributes, type ReactNode } from 'react'
import { initials } from '@/lib/events'
import { cn } from '@/lib/utils'

/** Page content, under the header of the layout. */
export function PageBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-3.5 px-4 pb-7 pt-4 lg:px-space-7', className)} {...props} />
}

interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode
  /** Shown after the title. */
  aside?: ReactNode
  /** Pads the content; leave it off for tables and lists. */
  padded?: boolean
}

/** A sheet of paper: surface, 1 px rule, straight corners, no shadow. */
export function Panel({ title, aside, padded, className, children, ...props }: PanelProps) {
  const id = useId()
  return (
    <section aria-labelledby={title ? id : undefined} className={cn('min-w-0 rounded-xs border border-rule bg-surface', className)} {...props}>
      {title && (
        <div className={cn('flex flex-wrap items-center gap-x-3.5 gap-y-1.5 px-4', padded ? 'pt-3.5' : 'border-b border-rule py-3')}>
          <h2 id={id} className="text-display-sm">{title}</h2>
          {aside}
        </div>
      )}
      {padded ? <div className="px-4 py-3.5">{children}</div> : children}
    </section>
  )
}

interface MetricTileProps {
  label: string
  value: ReactNode
  sub?: ReactNode
  tone?: 'critical' | 'ok' | 'warn' | 'fail'
  subTone?: 'impact' | 'ok' | 'fail'
  onClick?: () => void
}

const TONE = { critical: 'text-impact', ok: 'text-status-ok', warn: 'text-status-warn', fail: 'text-status-fail' }
const SUB_TONE = { impact: 'text-impact', ok: 'text-status-ok', fail: 'text-status-fail' }

export function MetricTile({ label, value, sub, tone, subTone, onClick }: MetricTileProps) {
  const content = (
    <>
      <span className="text-label text-muted">{label}</span>
      <span className={cn('text-display-xl', tone && TONE[tone])}>{value}</span>
      <span className={cn('block min-h-4 truncate text-xs', subTone ? SUB_TONE[subTone] : 'text-muted')}>{sub}</span>
    </>
  )
  const className = 'flex min-w-0 flex-col gap-1.5 rounded-xs border border-rule bg-surface px-4 py-3.5 text-left'
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(className, 'cursor-pointer transition-colors hover:bg-raised')}>{content}</button>
  ) : (
    <div className={className}>{content}</div>
  )
}

export function MetricGrid({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('grid grid-cols-2 gap-3 xl:grid-cols-4', className)} {...props} />
}

interface SegmentedProps<T extends string | number> {
  label: string
  options: { value: T; label: ReactNode }[]
  value: T
  onChange: (value: T) => void
}

export function Segmented<T extends string | number>({ label, options, value, onChange }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className="inline-flex shrink-0 border border-rule-strong bg-field">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'h-[30px] cursor-pointer whitespace-nowrap px-3 text-xs font-semibold transition-colors',
            option.value === value ? 'bg-action text-on-action' : 'text-ink-2 hover:bg-raised hover:text-ink',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

interface ViewTabsProps<T extends string> {
  label: string
  tabs: { value: T; label: string; count?: number }[]
  /** null when the filters match no saved view. */
  value: T | null
  onChange: (value: T) => void
  className?: string
}

/** Underlined tabs; the orange rule marks the one being read. */
export function ViewTabs<T extends string>({ label, tabs, value, onChange, className }: ViewTabsProps<T>) {
  return (
    <div role="group" aria-label={label} className={cn('flex gap-0.5 overflow-x-auto border-b border-rule no-scrollbar', className)}>
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          aria-pressed={tab.value === value}
          onClick={() => onChange(tab.value)}
          className={cn(
            'flex h-[38px] shrink-0 cursor-pointer items-center gap-2 border-b-2 px-3 text-[13px] font-semibold -outline-offset-2',
            tab.value === value ? 'border-now text-ink' : 'border-transparent text-ink-2 hover:text-ink',
          )}
        >
          {tab.label}
          {tab.count !== undefined && <span className="text-data-sm text-muted">{tab.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1.5 px-4 py-10 text-center">
      <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true" className="text-muted">
        <circle cx="12" cy="12" r="2.5" />
        <circle cx="12" cy="12" r="8.5" strokeDasharray="2.4 2.6" />
        <path d="M19 5.5h.01" />
      </svg>
      <p className="text-body-strong">{title}</p>
      {children && <div className="text-small text-muted">{children}</div>}
    </div>
  )
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex flex-1 items-center justify-center gap-3 p-16 text-data text-muted">
      <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-ink-2 border-t-transparent" />
      {label}
    </div>
  )
}

export function LiveDot({ tone = 'live' }: { tone?: 'live' | 'critical' }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block h-[7px] w-[7px] shrink-0 animate-pulse-live rounded-full bg-current', tone === 'live' ? 'text-live' : 'text-critical')}
    />
  )
}

export function Avatar({ name, className }: { name?: string; className?: string }) {
  return (
    <span
      title={name || 'Unassigned'}
      className={cn('inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full border border-rule-strong bg-raised text-[10px] font-bold text-ink', className)}
    >
      {initials(name)}
    </span>
  )
}
