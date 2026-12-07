import { useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { addDays, endOfDay, format, startOfDay, subDays } from 'date-fns'
import { Meter } from '../components/charts'
import { TypeTag } from '../components/event/EventTypeIcon'
import { EnvStamp, ImpactMark, StatusStamp } from '../components/event/Stamps'
import TeamContact from '../components/TeamContact'
import { PeriodNav } from '../components/ui/period-nav'
import { EmptyState, Loading, MetricTile, PageBody, Panel, Segmented } from '../components/ui/panel'
import { useEventSheet } from '../contexts/eventSheet'
import { eventsApi } from '../lib/api'
import { eventWindow, findConflicts, formatDuration, type Conflict, type ConflictMode } from '../lib/events'
import { catalogListQuery } from '../lib/queries'
import type { Event } from '../types/api'

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`
const PERIODS = [1, 3, 7, 14, 30]
// The search returns the events that start in the period: look back for those that run into it.
const LOOKBACK_DAYS = 7

export default function EventsOverlaps() {
  const { openEvent } = useEventSheet()
  const [mode, setMode] = useState<ConflictMode>('service')
  const [days, setDays] = useState(7)
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()))
  const [custom, setCustom] = useState<{ from: string; to: string } | null>(null)

  const range = useMemo(() => {
    if (custom?.from && custom.to && custom.from <= custom.to) return { start: new Date(`${custom.from}T00:00`), end: endOfDay(new Date(`${custom.to}T00:00`)) }
    return { start: anchor, end: endOfDay(addDays(anchor, days - 1)) }
  }, [custom, anchor, days])

  const { data, isLoading, isError } = useQuery({
    queryKey: ['events', 'overlaps', range.start.toISOString(), range.end.toISOString()],
    queryFn: () => eventsApi.search({ startDate: subDays(range.start, LOOKBACK_DAYS).toISOString(), endDate: range.end.toISOString() }),
    refetchInterval: 30_000,
    placeholderData: keepPreviousData,
  })
  const { data: catalogData } = useQuery(catalogListQuery)
  const catalogs = useMemo(() => new Map((catalogData?.catalogs ?? []).map((catalog) => [catalog.name, catalog])), [catalogData])

  const { conflicts, byDay, services } = useMemo(() => {
    const conflicts = findConflicts(data?.events ?? [], mode).filter((c) => c.end >= range.start && c.start <= range.end)
    const byDay = new Map<string, Conflict[]>()
    const services = new Map<string, number>()
    for (const conflict of conflicts) {
      const day = format(conflict.start, 'yyyy-MM-dd')
      byDay.set(day, [...(byDay.get(day) ?? []), conflict])
      for (const name of new Set([conflict.a.attributes.service, conflict.b.attributes.service])) services.set(name, (services.get(name) ?? 0) + 1)
    }
    return { conflicts, byDay: [...byDay], services: [...services].sort((a, b) => b[1] - a[1]) }
  }, [data, mode, range])

  const card = (event: Event, pair: Event[]) => {
    const span = eventWindow(event)!
    const catalog = catalogs.get(event.attributes.service)
    return (
      <div key={event.metadata?.id ?? event.title} className="flex min-w-0 flex-col gap-2.5 border border-rule p-3.5">
        <div className="flex flex-wrap items-center gap-1.5"><TypeTag type={event.attributes.type} /><StatusStamp status={event.attributes.status} />{event.attributes.impact && <ImpactMark />}</div>
        <button type="button" onClick={() => openEvent(event, pair)} className="cursor-pointer text-left text-body-strong underline-offset-2 [overflow-wrap:anywhere] hover:underline">{event.title}</button>
        <p className="text-data text-muted">{event.attributes.service} · {format(span.start, 'HH:mm')} → {event.attributes.endDate ? format(span.end, 'HH:mm') : '—'}</p>
        {catalog && <TeamContact catalog={catalog} />}
      </div>
    )
  }

  return (
    <PageBody>
      <div className="flex flex-wrap items-center gap-2.5">
        <Segmented label="Overlap rule" value={mode} onChange={setMode} options={[{ value: 'service', label: 'Same service and environment' }, { value: 'environment', label: 'Same environment' }]} />
        <Segmented
          label="Period"
          value={custom ? 0 : days}
          onChange={(value) => {
            if (value) { setCustom(null); setDays(value) } else setCustom({ from: format(range.start, 'yyyy-MM-dd'), to: format(range.end, 'yyyy-MM-dd') })
          }}
          options={[...PERIODS.map((value) => ({ value, label: plural(value, 'day') })), { value: 0, label: 'Custom' }]}
        />
        {custom ? (
          <span className="flex items-center gap-1.5">
            <input type="date" aria-label="From" className="input h-8 w-auto" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
            <input type="date" aria-label="To" className="input h-8 w-auto" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
          </span>
        ) : (
          <PeriodNav onPrevious={() => setAnchor(subDays(anchor, days))} onToday={() => setAnchor(startOfDay(new Date()))} onNext={() => setAnchor(addDays(anchor, days))} />
        )}
        <span className="ml-auto text-data-sm text-muted">{format(range.start, 'd MMM')} → {format(range.end, 'd MMM yyyy')}</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <MetricTile label="Overlaps" value={conflicts.length} tone={conflicts.length ? 'critical' : undefined} sub={mode === 'service' ? 'Same service and environment' : 'Same environment'} />
        <MetricTile label="Days affected" value={byDay.length} sub={`${format(range.start, 'd MMM')} → ${format(range.end, 'd MMM')}`} />
        <MetricTile label="Services involved" value={services.length} sub={services[0] ? `${services[0][0]} first` : 'None'} />
      </div>

      {isLoading ? <Loading label="Looking for overlaps" /> : conflicts.length === 0 ? (
        <Panel><EmptyState title={isError ? 'Events could not be loaded' : 'Clear skies'}>{isError ? 'Check that the Tracker API is reachable.' : 'No overlap over this period.'}</EmptyState></Panel>
      ) : (
        <div className="grid items-start gap-3.5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex min-w-0 flex-col gap-3.5">
            {byDay.map(([day, list]) => (
              <Panel key={day} title={format(new Date(`${day}T00:00`), 'EEEE d MMMM')} aside={<span className="text-data-sm text-muted">{plural(list.length, 'overlap')}</span>}>
                {list.map((conflict, i) => (
                  <div key={i} className="flex flex-col gap-3 border-b border-rule px-4 py-3.5 last:border-b-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span aria-hidden="true" className="h-3.5 w-[22px] shrink-0 bg-hatch" />
                      <span className="font-mono text-[13px] font-bold text-impact">{format(conflict.start, 'HH:mm')} → {format(conflict.end, 'HH:mm')}</span>
                      <span className="text-data text-muted">{formatDuration(conflict.end.getTime() - conflict.start.getTime())}</span>
                      <span className="ml-auto"><EnvStamp env={conflict.a.attributes.environment} /></span>
                    </div>
                    <div className="grid gap-3 lg:grid-cols-2">{[conflict.a, conflict.b].map((event) => card(event, [conflict.a, conflict.b]))}</div>
                  </div>
                ))}
              </Panel>
            ))}
          </div>
          <Panel padded title="Most affected services">
            <div className="flex flex-col gap-3">
              {services.slice(0, 8).map(([name, count]) => (
                <div key={name} className="grid grid-cols-[minmax(0,1fr)_90px_22px] items-center gap-2.5 text-[13px]">
                  <span className="truncate" title={name}>{name}</span>
                  <Meter value={count} max={services[0][1]} color="var(--chart-2)" />
                  <span className="text-right text-data">{count}</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}
    </PageBody>
  )
}
