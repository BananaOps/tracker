import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

interface MenuProps {
  label: ReactNode
  /** Accessible name, when the label is not enough. */
  ariaLabel?: string
  /** Classes of the trigger. */
  className?: string
  align?: 'start' | 'end'
  chevron?: boolean
  children: (close: () => void) => ReactNode
}

/** A button that opens a floating sheet. Escape, a click outside or close() shuts it. */
export function Menu({ label, ariaLabel, className = 'btn-secondary', align = 'start', chevron = true, children }: MenuProps) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointer = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    // Captured first, so that Escape closes the menu and not the sheet under it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  return (
    <div ref={root} className="relative inline-flex">
      <button ref={trigger} type="button" aria-label={ariaLabel} aria-expanded={open} onClick={() => setOpen(!open)} className={className}>
        {label}
        {chevron && <ChevronDown aria-hidden="true" className={cn('h-3 w-3 shrink-0 transition-transform', open && 'rotate-180')} strokeWidth={2.4} />}
      </button>
      {open && (
        <div className={cn('absolute top-full z-50 mt-1 flex max-h-[60vh] min-w-[220px] animate-fade-up flex-col gap-0.5 overflow-y-auto border border-rule-strong bg-surface p-1.5 text-ink shadow-overlay', align === 'end' ? 'right-0' : 'left-0')}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <p className="px-2 pb-1 pt-1.5 text-label text-muted">{children}</p>
}

interface MenuItemProps {
  onClick: () => void
  /** Set on choices; leave undefined on actions. */
  selected?: boolean
  className?: string
  children: ReactNode
}

export function MenuItem({ onClick, selected, className, children }: MenuItemProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn('flex min-h-8 w-full cursor-pointer items-center gap-2.5 px-2 py-1 text-left text-[13px] hover:bg-raised', selected && 'font-semibold', className)}
    >
      {children}
    </button>
  )
}
