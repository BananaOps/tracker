import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import type { Event } from '../types/api'
import { EventSheetContext } from './eventSheet'
import EventDrawer from '../components/event/EventDrawer'

/** One event drawer for the whole application, closed on navigation. */
export function EventSheetProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ event: Event; list: Event[] } | null>(null)
  const { pathname } = useLocation()

  const openEvent = useCallback((event: Event, list: Event[] = []) => setState({ event, list }), [])
  const close = useCallback(() => setState(null), [])
  useEffect(close, [pathname, close])

  const selectedId = state?.event.metadata?.id ?? null
  const value = useMemo(() => ({ selectedId, openEvent }), [selectedId, openEvent])

  return (
    <EventSheetContext.Provider value={value}>
      {children}
      {state && <EventDrawer event={state.event} list={state.list} onSelect={(event) => setState({ ...state, event })} onClose={close} />}
    </EventSheetContext.Provider>
  )
}
