import { useEffect, useRef } from 'react'
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import type { Event } from '@/types/api'
import EventSheet from './EventSheet'

interface EventDrawerProps {
  event: Event
  list: Event[]
  onSelect: (event: Event) => void
  onClose: () => void
}

export default function EventDrawer({ event, list, onSelect, onClose }: EventDrawerProps) {
  const panel = useRef<HTMLDivElement>(null)
  const index = list.findIndex((e) => e.metadata?.id === event.metadata?.id)
  const button = 'btn-ghost h-[30px] w-[30px] px-0'

  // Focus enters the drawer, and goes back where it was once closed.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    panel.current?.focus()
    return () => previous?.focus?.()
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-scrim" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={`Event: ${event.title}`}
        tabIndex={-1}
        className="relative flex h-full w-full max-w-drawer-w animate-slide-in flex-col border-l border-rule-strong bg-surface shadow-drawer outline-none"
      >
        <EventSheet
          key={event.metadata?.id}
          event={event}
          mode="drawer"
          onClose={onClose}
          controls={
            <>
              {list.length > 1 && index >= 0 && (
                <>
                  <button type="button" aria-label="Previous event" disabled={index === 0} onClick={() => onSelect(list[index - 1])} className={button}><ChevronUp aria-hidden="true" className="h-4 w-4" /></button>
                  <button type="button" aria-label="Next event" disabled={index === list.length - 1} onClick={() => onSelect(list[index + 1])} className={button}><ChevronDown aria-hidden="true" className="h-4 w-4" /></button>
                </>
              )}
              <button type="button" aria-label="Close" onClick={onClose} className={button}><X aria-hidden="true" className="h-4 w-4" /></button>
            </>
          }
        />
      </div>
    </div>
  )
}
