import type { ReactNode } from 'react'
import type { ChipVisual } from '../lib/badgeVisuals'
import { cn } from '../lib/utils'

export interface ChipOption<T extends string> {
  value: T
  label: string
  visual: ChipVisual
  icon?: ReactNode
}

interface ChipSelectProps<T extends string> {
  options: ChipOption<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel?: string
}

/** Single choice among stamps: the selected one is inked like the stamps of the lists. */
export default function ChipSelect<T extends string>({ options, value, onChange, ariaLabel }: ChipSelectProps<T>) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={ariaLabel}>
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn('inline-flex h-control-sm cursor-pointer items-center gap-1.5 border border-rule-strong px-2.5 text-stamp transition-colors', selected ? '' : 'bg-field font-normal text-ink-2 hover:border-ink-2 hover:text-ink')}
            style={selected ? { background: option.visual.bg, color: option.visual.text, borderColor: option.visual.border, boxShadow: `inset 0 0 0 1px ${option.visual.border}` } : undefined}
          >
            {option.icon}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
