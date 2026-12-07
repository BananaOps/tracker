import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  addDays, addHours, addMonths, addWeeks, differenceInCalendarDays, differenceInHours, endOfDay, endOfMonth, endOfWeek,
  format, isSameDay, startOfDay, startOfMonth, startOfWeek, subDays,
} from 'date-fns'
import { BadgeCheck } from 'lucide-react'
import { EventTypeIcon } from '../components/event/EventTypeIcon'
import { FilterBar } from '../components/event/FilterBar'
import { ImpactMark } from '../components/event/Stamps'
import { PeriodNav } from '../components/ui/period-nav'
import { EmptyState, Loading, PageBody, Panel, Segmented } from '../components/ui/panel'
import { useEventSheet } from '../contexts/eventSheet'
import { useEventFilters } from '../hooks/useEventFilters'
import { useNow } from '../hooks/useNow'
import { eventsApi } from '../lib/api'
import { eventStart, findConflicts } from '../lib/events'
import { getEnvironmentLabel, getStatusLabel, isEventApproved } from '../lib/eventUtils'
import { EVENT_TYPES, toStatusFamily, toTypeKey } from '../lib/status'
import { cropDay, layoutBars, toBar, type Bar } from '../lib/streamline'
import { cn } from '../lib/utils'

type Zoom = 'day' | 'week' | 'month'
type GroupBy = 'service' | 'environment'

const week = { weekStartsOn: 1 } as const
const RANGE: Record<Zoom, (date: Date) => { start: Date; end: Date }> = {
  day: (date) => ({ start: startOfDay(date), end: endOfDay(date) }),
  week: (date) => ({ start: startOfWeek(date, week), end: endOfWeek(date, week) }),
  month: (date) => ({ start: startOfMonth(date), end: endOfMonth(date) }),
}
const STEP: Record<Zoom, (date: Date, n: number) => Date> = { day: addDays, week: addWeeks, month: addMonths }

// The search returns the events that start in the period: look back for those still running into it.
const LOOKBACK_DAYS = 7
const TRACK = 30
const LABEL = 190

export default function EventsStreamline() {
  const now = useNow()
  const navigate = useNavigate()
  const { selectedId, openEvent } = useEventSheet()
  const [zoom, setZoom] = useState<Zoom>('day')
  const [groupBy, setGroupBy] = useState<GroupBy>('service')
  const [anchor, setAnchor] = useState(() => new Date())

  const range = useMemo(() => RANGE[zoom](anchor), [zoom, anchor])

  const { data, isLoading } = useQuery({
    queryKey: ['events', 'streamline', range.start.toISOString(), range.end.toISOString()],
    queryFn: () => eventsApi.search({ startDate: subDays(range.start, LOOKBACK_DAYS).toISOString(), endDate: range.end.toISOString() }),
    refetchInterval: 30_000,
    placeholderData: keepPreviousData,
  })

  const bars = useMemo(
    () => (data?.events ?? []).flatMap((event) => {
      const bar = toBar(event, now)
      return bar && bar.start <= range.end && (bar.planned ?? bar.end) >= range.start ? [bar] : []
    }),
    [data, range, now],
  )
  const events = useMemo(() => bars.map((bar) => bar.event), [bars])
  const state = useEventFilters(events)
  const { filtered } = state

  const view = useMemo(() => {
    const kept = new Set(filtered)
    const shown = bars.filter((bar) => kept.has(bar.event))
    const axis = zoom === 'day'
      ? cropDay(range.start, range.end, shown.flatMap((bar) => [bar.start, bar.planned ?? bar.end]).concat(isSameDay(now, range.start) ? now : []))
      : range
    const ms = axis.end.getTime() - axis.start.getTime()

    const lanes = new Map<string, Omit<Bar, 'track'>[]>()
    for (const bar of shown) {
      const key = String(bar.event.attributes[groupBy] || 'unspecified')
      lanes.set(key, [...(lanes.get(key) ?? []), bar])
    }
    const conflicts = findConflicts(filtered).filter((c) => c.start <= range.end && c.end >= range.start)

    const hours = zoom === 'day' ? differenceInHours(axis.end, axis.start) : 0
    const step = zoom === 'day' ? (hours > 14 ? 2 : 1) : zoom === 'month' ? 2 : 1
    const ticks = zoom === 'day'
      ? Array.from({ length: Math.ceil(hours / step) }, (_, i) => addHours(axis.start, i * step))
      : Array.from({ length: Math.ceil((differenceInCalendarDays(axis.end, axis.start) + 1) / step) }, (_, i) => addDays(axis.start, i * step))

    return {
      axis,
      conflicts,
      ticks,
      percent: (date: Date) => Math.min(100, Math.max(0, ((date.getTime() - axis.start.getTime()) / ms) * 100)),
      // A short event is drawn wide enough for its icon, and stacked accordingly.
      lanes: [...lanes]
        .map(([key, laneBars]) => ({ key, bars: layoutBars(laneBars, ms * 0.035), conflicts: conflicts.filter((c) => String(c.a.attributes[groupBy]) === key) }))
        .sort((a, b) => b.conflicts.length - a.conflicts.length || a.key.localeCompare(b.key)),
    }
  }, [bars, filtered, groupBy, zoom, range, now])

  const { axis, conflicts, percent, ticks, lanes } = view
  const conflict = conflicts[0]
  const showNow = now >= axis.start && now <= axis.end
  const title = zoom === 'day' ? format(range.start, 'EEE d MMM yyyy') : zoom === 'month' ? format(range.start, 'MMMM yyyy') : `${format(range.start, 'd MMM')} → ${format(range.end, 'd MMM yyyy')}`
  const ordered = [...filtered].sort((a, b) => (eventStart(a)?.getTime() ?? 0) - (eventStart(b)?.getTime() ?? 0))

  return (
    <PageBody>
      <FilterBar events={events} state={state}>
        <Segmented label="Group by" value={groupBy} onChange={setGroupBy} options={[{ value: 'service', label: 'Service' }, { value: 'environment', label: 'Environment' }]} />
      </FilterBar>

      {conflict && (
        <div className="flex flex-wrap items-center gap-3 border border-impact-line bg-impact-wash px-3.5 py-2">
          <span aria-hidden="true" className="h-3.5 w-[22px] shrink-0 bg-hatch" />
          <span className="text-[13px] font-bold text-impact">{conflicts.length} overlap{conflicts.length > 1 ? 's' : ''}</span>
          <span className="min-w-0 truncate text-[13px] text-ink-2">{conflict.a.title} × {conflict.b.title} · {format(conflict.start, zoom === 'day' ? 'HH:mm' : 'd MMM HH:mm')} → {format(conflict.end, 'HH:mm')}</span>
          <button type="button" onClick={() => navigate('/events/overlaps')} className="ml-auto h-control-sm cursor-pointer border border-impact-line px-3 text-xs font-semibold text-impact">All overlaps</button>
        </div>
      )}

      <Panel
        title={title}
        aside={
          <>
            <PeriodNav onPrevious={() => setAnchor(STEP[zoom](anchor, -1))} onToday={() => setAnchor(new Date())} onNext={() => setAnchor(STEP[zoom](anchor, 1))} />
            <Segmented label="Zoom" value={zoom} onChange={setZoom} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />
            <span className="ml-auto flex items-center gap-3.5 text-xs text-ink-2">
              <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-[18px] border-[1.5px] border-dashed border-ink-2" />Planned</span>
              <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-[18px] bg-hatch" />Overlap</span>
              <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-0.5 bg-now" />Now</span>
            </span>
          </>
        }
      >
        {isLoading ? <Loading label="Loading events" /> : lanes.length === 0 ? (
          <EmptyState title="Clear skies">{state.active ? 'No event matches these filters.' : 'No event over this period.'}</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <div className="relative min-w-[820px]">
              <div className="grid h-[30px] border-b border-rule" style={{ gridTemplateColumns: `${LABEL}px minmax(0,1fr)` }}>
                <span className="px-4 py-2 text-label text-muted">{groupBy}</span>
                <span className="relative">
                  {ticks.map((tick) => (
                    <span key={tick.toISOString()} className={cn('absolute top-[7px] pl-1.5 text-data-sm', zoom !== 'day' && isSameDay(tick, now) ? 'font-bold text-now-text' : 'text-muted')} style={{ left: `${percent(tick)}%` }}>
                      {format(tick, zoom === 'day' ? 'HH:mm' : zoom === 'week' ? 'EEE d' : 'd')}
                    </span>
                  ))}
                </span>
              </div>

              {lanes.map((lane) => {
                const tracks = Math.max(...lane.bars.map((bar) => bar.track)) + 1
                const name = groupBy === 'environment' ? getEnvironmentLabel(lane.key) ?? lane.key : lane.key
                const environments = [...new Set(lane.bars.map((bar) => getEnvironmentLabel(bar.event.attributes.environment)).filter(Boolean))]
                return (
                  <div key={lane.key} className="grid border-b border-rule last:border-b-0" style={{ gridTemplateColumns: `${LABEL}px minmax(0,1fr)`, height: tracks * TRACK + 18 }}>
                    <span className="flex min-w-0 flex-col justify-center px-4">
                      <span className="truncate text-[13px] font-semibold" title={name}>{name}</span>
                      <span className="truncate text-[11px] text-muted">{groupBy === 'service' ? environments.join(', ') : `${lane.bars.length} event${lane.bars.length > 1 ? 's' : ''}`}</span>
                    </span>
                    <span className="relative overflow-hidden">
                      {ticks.map((tick) => <span key={tick.toISOString()} aria-hidden="true" className="absolute inset-y-0 w-px bg-rule" style={{ left: `${percent(tick)}%` }} />)}
                      {lane.bars.map(({ event, start, end, planned, track }) => {
                        const type = EVENT_TYPES[toTypeKey(event.attributes.type)]
                        const left = percent(start)
                        const isPlan = toStatusFamily(event.attributes.status) === 'plan'
                        const top = track * TRACK + 8
                        const label = `${event.title} · ${getStatusLabel(event.attributes.status)} · ${format(start, 'd MMM HH:mm')} → ${format(planned ?? end, 'd MMM HH:mm')}`
                        return (
                          <span key={event.metadata?.id ?? `${event.title}-${start.toISOString()}`}>
                            {planned && <span aria-hidden="true" className="absolute h-6 border-[1.5px] border-dashed" style={{ top, left: `${left}%`, width: `${percent(planned) - left}%`, borderColor: type.color }} />}
                            <button
                              type="button"
                              title={label}
                              aria-label={label}
                              onClick={() => openEvent(event, ordered)}
                              className={cn(
                                'absolute flex h-6 min-w-6 cursor-pointer items-center gap-1 overflow-hidden whitespace-nowrap border px-[5px] text-[11.5px] font-semibold text-ink hover:brightness-110',
                                isPlan ? 'border-dashed bg-surface' : type.tint,
                                selectedId && selectedId === event.metadata?.id && 'outline-2 outline-now',
                              )}
                              style={{ top, left: `min(${left}%, calc(100% - 24px))`, width: `${Math.max(0, percent(end) - left)}%`, borderColor: type.color }}
                            >
                              <EventTypeIcon type={event.attributes.type} size={13} />
                              {event.attributes.impact && <ImpactMark compact />}
                              {isEventApproved(event) && <BadgeCheck aria-hidden="true" className="h-3 w-3 shrink-0 text-status-ok" />}
                              <span className="truncate">{event.title}</span>
                            </button>
                          </span>
                        )
                      })}
                      {lane.conflicts.map((c, i) => (
                        <span key={i} aria-hidden="true" className="pointer-events-none absolute bottom-0.5 h-1.5 min-w-2 bg-hatch" style={{ left: `${percent(c.start)}%`, width: `${percent(c.end) - percent(c.start)}%` }} />
                      ))}
                    </span>
                  </div>
                )
              })}

              {showNow && (
                <span aria-hidden="true" className="pointer-events-none absolute bottom-0 top-[22px] w-0.5 bg-now" style={{ left: `calc(${LABEL}px + (100% - ${LABEL}px) * ${percent(now) / 100})` }}>
                  <span className="absolute -left-5 -top-[17px] bg-now px-1 font-mono text-[10px] font-bold leading-4 text-on-now">{format(now, 'HH:mm')}</span>
                </span>
              )}
            </div>
          </div>
        )}
      </Panel>
    </PageBody>
  )
}
