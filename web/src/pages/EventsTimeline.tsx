import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { endOfDay, format, isToday, isYesterday, startOfDay, subDays } from 'date-fns'
import { ArrowDown, ArrowUp, ChevronDown } from 'lucide-react'
import { EventTable, EventTableHead } from '../components/event/EventRows'
import { EventViews, FilterBar } from '../components/event/FilterBar'
import { EventTypeIcon } from '../components/event/EventTypeIcon'
import { Menu, MenuItem, MenuLabel } from '../components/ui/menu'
import { EmptyState, Loading, PageBody, Panel } from '../components/ui/panel'
import { useEventSheet } from '../contexts/eventSheet'
import { useEventFilters } from '../hooks/useEventFilters'
import { useNow } from '../hooks/useNow'
import { eventsApi } from '../lib/api'
import { eventStart, formatDuration, isInFlight } from '../lib/events'
import { getEnvironmentLabel } from '../lib/eventUtils'
import { EVENT_TYPES, toTypeKey } from '../lib/status'
import { cn } from '../lib/utils'
import type { Event } from '../types/api'

const PERIODS = [1, 2, 7, 14, 30, 60, 90]
const periodLabel = (days: number) => (days === 1 ? 'Today' : `Last ${days} days`)

type SortField = 'startDate' | 'endDate' | 'createdAt'
const SORTS: { value: SortField; label: string }[] = [
  { value: 'startDate', label: 'Start date' },
  { value: 'endDate', label: 'End date' },
  { value: 'createdAt', label: 'Creation date' },
]

function dateFor(event: Event, field: SortField): Date | null {
  if (field === 'startDate') return eventStart(event)
  const value = field === 'createdAt' ? event.metadata?.createdAt : event.attributes.endDate
  const date = value ? new Date(value) : null
  return date && !Number.isNaN(date.getTime()) ? date : eventStart(event)
}

/** Deployments and operations under way. The API has no progress, so the track only shows that they run. */
function InFlight({ events, now }: { events: Event[]; now: Date }) {
  const [open, setOpen] = useState(false)
  const { openEvent } = useEventSheet()
  return (
    <Panel>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn('flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left hover:bg-raised', open && 'border-b border-rule')}>
        <span className="text-display-sm">In flight</span>
        <span className="bg-action px-1.5 font-mono text-[11px] font-bold text-on-action">{events.length}</span>
        <span className="min-w-0 flex-1 truncate text-small text-ink-2">{events.map((event) => event.title).join(' — ')}</span>
        <span className="flex items-center gap-1.5 text-xs text-muted">{open ? 'Fold' : 'Details'}<ChevronDown aria-hidden="true" className={cn('h-3 w-3 transition-transform', open && 'rotate-180')} strokeWidth={2.4} /></span>
      </button>
      {open && events.map((event) => {
        const type = toTypeKey(event.attributes.type)
        return (
          <button key={event.metadata?.id} type="button" onClick={() => openEvent(event, events)} className="grid w-full cursor-pointer grid-cols-[minmax(0,1.2fr)_minmax(100px,1fr)_100px] items-center gap-4 border-b border-rule px-4 py-2 text-left last:border-b-0 hover:bg-raised">
            <span className="flex min-w-0 items-center gap-2.5">
              <EventTypeIcon type={type} size={17} />
              <span className="truncate text-body-strong">{event.title}</span>
              <span className="whitespace-nowrap text-xs text-muted">→ {getEnvironmentLabel(event.attributes.environment) ?? event.attributes.service}</span>
            </span>
            <span aria-hidden="true" className="relative h-6">
              <span className="absolute inset-x-0 top-[11px] border-t-[1.5px] border-dashed border-rule-strong" />
              <span className="absolute top-[7px] h-[9px] w-[9px] animate-sweep rounded-full" style={{ background: EVENT_TYPES[type].color }} />
            </span>
            <span className="text-right text-data text-ink-2">T+{formatDuration(now.getTime() - eventStart(event)!.getTime())}</span>
          </button>
        )
      })}
    </Panel>
  )
}

export default function EventsTimeline() {
  const now = useNow()
  const [params, setParams] = useSearchParams()
  const [sortField, setSortField] = useState<SortField>('startDate')
  const [newestFirst, setNewestFirst] = useState(true)
  const [draft, setDraft] = useState({ from: '', to: '' })

  const from = params.get('from')
  const to = params.get('to')
  const custom = from && to ? { from, to } : null
  const days = Number(params.get('days')) || 7

  const setPeriod = (values: Record<string, string>) =>
    setParams((current) => {
      const next = new URLSearchParams(current)
      for (const key of ['days', 'from', 'to']) next.delete(key)
      for (const [key, value] of Object.entries(values)) next.set(key, value)
      return next
    }, { replace: true })

  // The period is computed at each fetch, so that the page keeps up with the clock.
  const { data, isLoading, isError } = useQuery({
    queryKey: ['events', 'timeline', days, from, to],
    queryFn: () => {
      const today = new Date()
      const start = custom ? new Date(`${custom.from}T00:00`) : subDays(today, days - 1)
      const end = custom ? new Date(`${custom.to}T00:00`) : today
      return eventsApi.search({ startDate: startOfDay(start).toISOString(), endDate: endOfDay(end).toISOString() })
    },
    refetchInterval: 30_000,
  })

  const events = useMemo(() => data?.events ?? [], [data])
  const state = useEventFilters(events)
  const { filtered } = state

  const { sorted, groups } = useMemo(() => {
    const direction = newestFirst ? -1 : 1
    const time = (event: Event) => dateFor(event, sortField)?.getTime() ?? 0
    const sorted = [...filtered].sort((a, b) => direction * (time(a) - time(b)))
    const groups = new Map<string, Event[]>()
    for (const event of sorted) {
      const date = dateFor(event, sortField)
      const key = date ? format(date, 'yyyy-MM-dd') : ''
      groups.set(key, [...(groups.get(key) ?? []), event])
    }
    return { sorted, groups: [...groups] }
  }, [filtered, sortField, newestFirst])

  const dayLabel = (key: string) => {
    if (!key) return 'No date'
    const date = new Date(`${key}T00:00`)
    return `${isToday(date) ? 'Today · ' : isYesterday(date) ? 'Yesterday · ' : ''}${format(date, 'EEE d MMM yyyy')}`
  }

  const inFlight = filtered.filter((event) => isInFlight(event, now))
  const SortIcon = newestFirst ? ArrowDown : ArrowUp

  return (
    <PageBody className="pt-1">
      <EventViews events={events} state={state} />
      <FilterBar events={events} state={state}>
        <Menu className="btn-secondary h-8" ariaLabel="Period" label={custom ? `${custom.from} → ${custom.to}` : periodLabel(days)}>
          {(close) => (
            <>
              <MenuLabel>Period</MenuLabel>
              {PERIODS.map((value) => (
                <MenuItem key={value} selected={!custom && value === days} onClick={() => { setPeriod({ days: String(value) }); close() }}>{periodLabel(value)}</MenuItem>
              ))}
              <MenuLabel>Custom</MenuLabel>
              <form className="flex flex-col gap-1.5 px-2 pb-1.5" onSubmit={(e) => { e.preventDefault(); setPeriod(draft); close() }}>
                <input type="date" required aria-label="From" className="input" max={draft.to || undefined} value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
                <input type="date" required aria-label="To" className="input" min={draft.from || undefined} value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
                <button type="submit" className="btn-primary h-8">Apply</button>
              </form>
            </>
          )}
        </Menu>
        <Menu className="btn-secondary h-8" ariaLabel="Sort" label={<><SortIcon aria-hidden="true" className="h-3.5 w-3.5" />{SORTS.find((s) => s.value === sortField)!.label}</>}>
          {(close) => (
            <>
              <MenuLabel>Sort by</MenuLabel>
              {SORTS.map((sort) => <MenuItem key={sort.value} selected={sort.value === sortField} onClick={() => { setSortField(sort.value); close() }}>{sort.label}</MenuItem>)}
              <MenuLabel>Order</MenuLabel>
              <MenuItem selected={newestFirst} onClick={() => { setNewestFirst(true); close() }}>Newest first</MenuItem>
              <MenuItem selected={!newestFirst} onClick={() => { setNewestFirst(false); close() }}>Oldest first</MenuItem>
            </>
          )}
        </Menu>
      </FilterBar>

      {inFlight.length > 0 && <InFlight events={inFlight} now={now} />}

      {isLoading ? <Loading label="Loading events" /> : (
        <Panel>
          <EventTableHead />
          {groups.map(([key, dayEvents]) => (
            <section key={key} aria-label={dayLabel(key)} className="border-b border-rule last:border-b-0">
              <h2 className="flex items-center justify-between border-b border-rule bg-raised px-4 py-1.5 text-label text-ink-2"><span>{dayLabel(key)}</span><span>{dayEvents.length}</span></h2>
              <EventTable events={dayEvents} list={sorted} dateOf={(event) => dateFor(event, sortField)} />
            </section>
          ))}
          {groups.length === 0 && (
            <EmptyState title={isError ? 'Events could not be loaded' : 'Clear skies'}>
              {isError ? 'Check that the Tracker API is reachable.' : state.active ? 'No event matches these filters.' : 'No event over this period.'}
            </EmptyState>
          )}
        </Panel>
      )}
    </PageBody>
  )
}
