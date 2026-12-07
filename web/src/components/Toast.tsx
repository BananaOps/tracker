import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Check, TriangleAlert, X } from 'lucide-react'
import { cn } from '../lib/utils'

interface ToastProps {
  message: string
  tone?: 'success' | 'error'
  onClose: () => void
  duration?: number
}

export default function Toast({ message, tone = 'success', onClose, duration = tone === 'error' ? 7000 : 3000 }: ToastProps) {
  // Un nouveau message relance le délai
  useEffect(() => {
    const timer = setTimeout(onClose, duration)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, duration])

  const Icon = tone === 'error' ? TriangleAlert : Check
  return createPortal(
    <div role={tone === 'error' ? 'alert' : 'status'} className="fixed right-4 top-4 z-70 flex min-w-[280px] max-w-md animate-slide-in items-center gap-2.5 border border-rule-strong bg-raised px-3 py-2.5 text-[13px] font-medium text-ink shadow-overlay">
      <Icon aria-hidden="true" className={cn('h-4 w-4 shrink-0', tone === 'error' ? 'text-status-fail' : 'text-status-ok')} />
      <span className="flex-1">{message}</span>
      <button type="button" onClick={onClose} aria-label="Dismiss" className="cursor-pointer text-ink-2 hover:text-ink"><X aria-hidden="true" className="h-4 w-4" /></button>
    </div>,
    document.body,
  )
}
