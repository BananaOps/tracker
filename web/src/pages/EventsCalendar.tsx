import { useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { addMonths, eachDayOfInterval, endOfDay, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, isWeekend, startOfDay, startOfMonth, startOfWeek, subDays } from 'date-fns'
import { Snowflake } from 'lucide-react'
import { FilterBar } from '../components/event/FilterBar'
import { EventTypeIcon } from '../components/event/EventTypeIcon'
import { ImpactMark, StatusStamp } from '../components/event/Stamps'
import { PeriodNav } from '../components/ui/period-nav'
import { EmptyState, PageBody, Panel } from '../components/ui/panel'
import { useEventSheet } from '../contexts/eventSheet'
import { useEventFilters } from '../hooks/useEventFilters'
import { useFreezes } from '../hooks/useFreezes'
import { useNow } from '../hooks/useNow'
import { eventsApi } from '../lib/api'
import { eventStart, eventWindow, findConflicts } from '../lib/events'
import { overlaps, strictFirst } from '../lib/freezes'
import { getEnvironmentLabel } from '../lib/eventUtils'
import { EVENT_TYPES, toTypeKey } from '../lib/status'
import { cn } from '../lib/utils'
import type { Event } from '../types/api'

const week = { weekStartsOn: 1 } as const
// The search returns the events that start in the period: look back for those that run into it.
const LOOKBACK_DAYS = 7
const LINES = 3

const touches = (event: Event, start: Date, end: Date) => {
  const span = eventWindow(event)
  return !!span && span.start <= end && span.end >= start
}

export default function EventsCalendar() {
  const now = useNow()
  const { openEvent } = useEventSheet()
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [selected, setSelected] = useState(() => startOfDay(new Date()))

  const grid = useMemo(() => ({ start: startOfWeek(month, week), end: endOfWeek(endOfMonth(month), week) }), [month])

  const { data, isError } = useQuery({
    queryKey: ['events', 'calendar', grid.start.toISOString(), grid.end.toISOString()],
    queryFn: () => eventsApi.search({ startDate: subDays(grid.start, LOOKBACK_DAYS).toISOString(), endDate: grid.end.toISOString() }),
    refetchInterval: 30_000,
    placeholderData: keepPreviousData,
  })

  const events = useMemo(() => (data?.events ?? []).filter((event) => touches(event, grid.start, grid.end)), [data, grid])
  const state = useEventFilters(events)
  const { filtered } = state

  const days = useMemo(() => {
    const sorted = [...filtered].sort((a, b) => eventStart(a)!.getTime() - eventStart(b)!.getTime())
    const conflicts = findConflicts(sorted)
    return eachDayOfInterval(grid).map((day) => ({
      day,
      events: sorted.filter((event) => touches(event, day, endOfDay(day))),
      conflicts: conflicts.filter((c) => c.start <= endOfDay(day) && c.end >= day).length,
    }))
  }, [filtered, grid])

  const { data: freezes = [] } = useFreezes()
  const freezesOn = (day: Date) => freezes.filter((freeze) => overlaps(freeze, day, endOfDay(day))).sort(strictFirst)

  const current = days.find(({ day }) => isSameDay(day, selected))
  const dayEvents = current?.events ?? []

  const goTo = (target: Date) => {
    setMonth(startOfMonth(target))
    setSelected(isSameMonth(target, now) ? startOfDay(now) : startOfMonth(target))
  }

  return (
    <PageBody>
      <FilterBar events={events} state={state} />
      {isError && <p role="alert" className="text-small text-status-fail">Events could not be loaded. Check that the Tracker API is reachable.</p>}

      <div className="grid items-start gap-3.5 xl:grid-cols-[minmax(0,1fr)_330px]">
        <Panel
          title={format(month, 'MMMM yyyy')}
          aside={<span className="ml-auto"><PeriodNav onPrevious={() => goTo(addMonths(month, -1))} onToday={() => goTo(now)} onNext={() => goTo(addMonths(month, 1))} /></span>}
        >
          <div aria-hidden="true" className="grid grid-cols-7 border-b border-rule">
            {days.slice(0, 7).map(({ day }) => <span key={day.toISOString()} className="px-2 py-1.5 text-label text-muted">{format(day, 'EEE')}</span>)}
          </div>
          <div className="grid grid-cols-7">
            {days.map(({ day, events: list, conflicts }) => {
              const isSelected = isSameDay(day, selected)
              const visible = list.length > LINES + 1 ? LINES : list.length
              const frozen = freezesOn(day)
              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`${format(day, 'EEEE d MMMM')}, ${list.length} event${list.length === 1 ? '' : 's'}${conflicts ? `, ${conflicts} overlap${conflicts > 1 ? 's' : ''}` : ''}${frozen.length ? `, freeze: ${frozen[0].title}` : ''}`}
                  onClick={() => setSelected(day)}
                  className={cn(
                    'flex h-28 min-w-0 cursor-pointer flex-col gap-[3px] border-b border-r border-rule px-1.5 py-1.5 text-left -outline-offset-2 [&:nth-child(7n)]:border-r-0',
                    isSelected ? 'bg-selected shadow-[inset_0_0_0_2px_var(--now)]' : cn('hover:bg-raised', isWeekend(day) && 'bg-raised/60'),
                  )}
                >
                  <span className="flex items-center">
                    <span className={cn('px-1 font-mono text-xs font-bold', isSameDay(day, now) ? 'bg-now text-on-now' : !isSameMonth(day, month) && 'font-normal text-muted')}>{format(day, 'd')}</span>
                    {frozen.length > 0 && <span title={frozen.map((freeze) => freeze.title).join(', ')} className="ml-1 flex min-w-0 items-center gap-1 text-[10.5px] text-status-run"><Snowflake aria-hidden="true" className="h-3 w-3 shrink-0" /><span className="truncate">{frozen[0].title}</span></span>}
                    {conflicts > 0 && <span aria-hidden="true" title="Overlap" className="ml-auto h-2 w-3 bg-hatch" />}
                  </span>
                  {list.slice(0, visible).map((event, i) => (
                    <span key={event.metadata?.id ?? i} className="flex min-w-0 items-center gap-1.5 text-[11.5px] leading-[1.35] text-ink-2">
                      <span className="h-[7px] w-[7px] shrink-0" style={{ background: EVENT_TYPES[toTypeKey(event.attributes.type)].color }} />
                      <span className="truncate">{event.title}</span>
                      {event.attributes.impact && <ImpactMark compact />}
                    </span>
                  ))}
                  {list.length > visible && <span className="text-data-sm text-muted">+{list.length - visible} more</span>}
                </button>
              )
            })}
          </div>
        </Panel>

        <Panel title={format(selected, 'EEEE d MMMM')} aside={<span className="text-data-sm text-muted">{dayEvents.length} event{dayEvents.length === 1 ? '' : 's'}</span>}>
          {freezesOn(selected).map((freeze) => (
            <p key={freeze.id} className="flex items-center gap-2 border-b border-rule bg-status-run-wash px-4 py-2 text-small text-status-run"><Snowflake aria-hidden="true" className="h-4 w-4 shrink-0" />{freeze.strict ? 'Strict freeze' : 'Freeze'}: {freeze.title}</p>
          ))}
          {dayEvents.length === 0 && <EmptyState title="Clear skies">Nothing on this day.</EmptyState>}
          {dayEvents.map((event, i) => {
            const span = eventWindow(event)!
            return (
              <button key={event.metadata?.id ?? i} type="button" onClick={() => openEvent(event, dayEvents)} className="grid w-full cursor-pointer grid-cols-[40px_18px_minmax(0,1fr)] gap-2.5 border-b border-rule px-4 py-2.5 text-left last:border-b-0 -outline-offset-2 hover:bg-raised">
                <span className="flex flex-col text-data text-muted"><span>{format(span.start, 'HH:mm')}</span>{span.end > span.start && <span>{format(span.end, 'HH:mm')}</span>}</span>
                <EventTypeIcon type={event.attributes.type} size={17} />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="truncate text-[13px] font-semibold">{event.title}</span>
                  <span className="truncate text-xs text-muted">{[event.attributes.service, getEnvironmentLabel(event.attributes.environment)].filter(Boolean).join(' · ')}</span>
                  <span className="flex flex-wrap items-center gap-2"><StatusStamp status={event.attributes.status} />{event.attributes.impact && <ImpactMark />}</span>
                </span>
              </button>
            )
          })}
        </Panel>
      </div>
    </PageBody>
  )
}
