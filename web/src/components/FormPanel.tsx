import { useEffect, type FormEvent, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '../lib/utils'

interface FormPanelProps {
  /** Small icon shown in the header badge. */
  icon: ReactNode
  title: string
  subtitle?: string
  /** Max width of the panel. */
  size?: 'md' | 'lg'
  onClose: () => void
  onSubmit: (e: FormEvent) => void
  submitLabel: string
  submitIcon?: ReactNode
  submitting?: boolean
  submitDisabled?: boolean
  /** Optional error banner rendered at the top of the scrollable body. */
  error?: ReactNode
  children: ReactNode
}

export default function FormPanel({
  icon,
  title,
  subtitle,
  size = 'md',
  onClose,
  onSubmit,
  submitLabel,
  submitIcon,
  submitting = false,
  submitDisabled = false,
  error,
  children,
}: FormPanelProps) {

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [onClose])

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-scrim" onClick={onClose} />
      <form
        onSubmit={onSubmit}
        className={cn('relative flex h-full w-full animate-slide-in flex-col border-l border-rule-strong bg-surface text-ink shadow-drawer', size === 'lg' ? 'max-w-3xl' : 'max-w-2xl')}
      >
        <div className="flex h-[30px] shrink-0 items-center bg-action px-5 font-mono text-[11px] uppercase tracking-[0.08em] text-on-action">New sheet</div>
        <div className="flex shrink-0 items-center gap-3 border-b border-rule px-5 py-3.5">
          <span aria-hidden="true" className="text-ink-2">{icon}</span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-display">{title}</h2>
            {subtitle && <p className="truncate text-small text-muted">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="btn-ghost h-[30px] w-[30px] px-0"><X aria-hidden="true" className="h-4 w-4" /></button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {error && <div role="alert" className="mb-5 border border-status-fail bg-status-fail-wash px-3.5 py-2.5 text-small text-status-fail">{error}</div>}
          {children}
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t border-rule px-5 py-3">
          <button type="submit" disabled={submitting || submitDisabled} className="btn-primary">
            {submitting ? <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : submitIcon}
            {submitLabel}
          </button>
          <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
        </div>
      </form>
    </div>
  )
}
