import type { TypeCounts } from '@/lib/events'
import { EVENT_TYPES, TYPE_KEYS } from '@/lib/status'
import { cn } from '@/lib/utils'

export interface TypeColumn {
  key: string
  /** Under the column; '' to skip a label on dense axes. */
  label: string
  /** Full name of the period, for the tooltip. */
  title: string
  counts: TypeCounts
  current?: boolean
}

export function TypeLegend() {
  return (
    <span className="flex flex-wrap gap-x-3.5 gap-y-1.5">
      {TYPE_KEYS.map((key) => (
        <span key={key} className="flex items-center gap-1.5 text-xs text-ink-2">
          <span aria-hidden="true" className="h-2.5 w-2.5" style={{ background: EVENT_TYPES[key].series }} />
          {EVENT_TYPES[key].plural}
        </span>
      ))}
    </span>
  )
}

const total = (counts: TypeCounts) => TYPE_KEYS.reduce((sum, key) => sum + counts[key], 0)

/** Events per period, stacked by type. With onSelect, each column opens its period. */
export function TypeColumns({ columns, height = 150, onSelect }: { columns: TypeColumn[]; height?: number; onSelect?: (key: string) => void }) {
  const max = Math.max(1, ...columns.map((c) => total(c.counts)))
  const gap = columns.length > 20 ? 'gap-1' : 'gap-2'
  return (
    <div className="flex flex-col gap-2">
      <div className={cn('flex items-end border-b border-rule-strong', gap)} style={{ height }}>
        {columns.map((column) => {
          const present = TYPE_KEYS.filter((key) => column.counts[key] > 0)
          const count = total(column.counts)
          const tip = [`${column.title} · ${count} event${count === 1 ? '' : 's'}`, ...present.map((key) => `${EVENT_TYPES[key].plural}: ${column.counts[key]}`)].join('\n')
          const bars = present.map((key, i) => (
            <span
              key={key}
              className={cn('block w-full', i === present.length - 1 && 'rounded-t-[3px]')}
              style={{ height: `${(column.counts[key] / max) * 100}%`, background: EVENT_TYPES[key].series }}
            />
          ))
          const className = 'flex h-full min-w-0 flex-1 flex-col-reverse gap-0.5'
          return onSelect ? (
            <button key={column.key} type="button" title={tip} aria-label={tip} onClick={() => onSelect(column.key)} className={cn(className, 'cursor-pointer hover:bg-raised')}>{bars}</button>
          ) : (
            <div key={column.key} role="img" title={tip} aria-label={tip} className={className}>{bars}</div>
          )
        })}
      </div>
      <div aria-hidden="true" className={cn('flex', gap)}>
        {columns.map((column) => (
          <span key={column.key} className={cn('min-w-0 flex-1 whitespace-nowrap text-center font-mono text-[10px]', column.current ? 'font-bold text-now-text' : 'text-muted')}>{column.label}</span>
        ))}
      </div>
    </div>
  )
}

/** A horizontal bar on its track. */
export function Meter({ value, max, color = 'var(--chart-1)', className }: { value: number; max: number; color?: string; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('block h-2.5 min-w-0 flex-1 bg-raised', className)}>
      <span className="block h-full rounded-r-[3px]" style={{ width: `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%`, background: color }} />
    </span>
  )
}
