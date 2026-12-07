import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Maximize2, X } from 'lucide-react'
import { useEventSheet } from '@/contexts/eventSheet'
import ServiceSheet from './ServiceSheet'

/** The sheet of a service over the catalog. */
export default function ServiceDrawer({ name, onClose }: { name: string; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null)
  const { selectedId } = useEventSheet()

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    panel.current?.focus()
    return () => previous?.focus?.()
  }, [])

  // Escape closes the event sheet first, when one is open above.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !selectedId) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, selectedId])

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-scrim" onClick={onClose} />
      <div ref={panel} role="dialog" aria-modal="true" aria-label={`Service: ${name}`} tabIndex={-1} className="relative flex h-full w-full max-w-4xl animate-slide-in flex-col border-l border-rule-strong bg-mission shadow-drawer outline-none">
        <ServiceSheet
          key={name}
          name={name}
          onDeleted={onClose}
          controls={
            <>
              <Link to={`/catalog/${encodeURIComponent(name)}`} aria-label="Open the full page" title="Full page" className="btn-ghost w-control-md px-0"><Maximize2 aria-hidden="true" className="h-4 w-4" /></Link>
              <button type="button" aria-label="Close" onClick={onClose} className="btn-ghost w-control-md px-0"><X aria-hidden="true" className="h-4 w-4" /></button>
            </>
          }
        />
      </div>
    </div>
  )
}
