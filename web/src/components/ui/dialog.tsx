import * as React from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { X } from 'lucide-react'

interface DialogProps {
  open: boolean
  onClose: () => void
  /** Accessible name. */
  label?: string
  children: React.ReactNode
}

export function Dialog({ open, onClose, label, children }: DialogProps) {
  React.useEffect(() => {
    if (!open) return
    // Captured first, so that Escape closes the dialog and not the sheet under it.
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    document.addEventListener('keydown', handler, true)
    return () => document.removeEventListener('keydown', handler, true)
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-60 flex items-start justify-center pt-[15vh] text-ink">
      <div className="absolute inset-0 bg-scrim" onClick={onClose} />
      <div className="relative z-10 mx-4 w-full max-w-xl animate-fade-up">{children}</div>
    </div>,
    document.body,
  )
}

export function DialogContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('overflow-hidden rounded-xs border border-rule-strong bg-surface shadow-overlay', className)} {...props} />
}

export function DialogClose({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Close" className="btn-ghost h-7 w-7 px-0">
      <X aria-hidden="true" className="h-4 w-4" />
    </button>
  )
}

export function DialogHeader({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('flex items-center justify-between border-b border-rule px-5 py-3', className)}>{children}</div>
}

export function DialogTitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h2 className={cn('text-display-sm', className)}>{children}</h2>
}
