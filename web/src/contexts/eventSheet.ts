import { createContext, useContext } from 'react'
import type { Event } from '../types/api'

interface EventSheetContextValue {
  selectedId: string | null
  /** Opens the sheet of an event; `list` feeds its previous and next buttons. */
  openEvent: (event: Event, list?: Event[]) => void
}

// The provider lives in EventSheetContext.tsx: a module that exports
// components only keeps React Fast Refresh working.
export const EventSheetContext = createContext<EventSheetContextValue | undefined>(undefined)

export function useEventSheet() {
  const ctx = useContext(EventSheetContext)
  if (!ctx) {
    throw new Error('useEventSheet must be used within an EventSheetProvider')
  }
  return ctx
}
