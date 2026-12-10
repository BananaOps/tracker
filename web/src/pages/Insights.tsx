import { useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { addDays, differenceInCalendarDays, endOfDay, format, startOfDay, subDays } from 'date-fns'
import { X } from 'lucide-react'
import { Meter, TypeColumns, TypeLegend } from '../components/charts'
import Combobox from '../components/Combobox'
import { EventTable } from '../components/event/EventRows'
import { EmptyState, Loading, MetricGrid, MetricTile, PageBody, Panel, Segmented } from '../components/ui/panel'
import { eventsApi } from '../lib/api'
import { countByType, eventStart, formatDuration } from '../lib/events'
import { getEnvironmentLabel } from '../lib/eventUtils'
import { doraMetrics, failureLevel, formatFrequency, frequencyLevel, restoreLevel, type DoraLevel } from '../lib/dora'
import { periodMetrics, serviceActivity } from '../lib/insights'
import { catalogListQuery } from '../lib/queries'
import { EVENT_TYPES, TYPE_KEYS } from '../lib/status'
import { cn } from '../lib/utils'
import { Environment, type Event } from '../types/api'

const PERIODS = [7, 14, 30, 60, 90]
const TOP_SERVICES = 10

const deltaText = (current: number | null, previous: number | null, unit: 'percent' | 'points') => {
  if (current === null || previous === null || (unit === 'percent' && previous === 0)) return 'No earlier data'
  const delta = unit === 'points' ? current - previous : ((current - previous) / previous) * 100
  if (Math.abs(delta) < 0.05) return 'Same as before'
  return `${delta > 0 ? '▲' : '▼'} ${Math.abs(delta).toFixed(unit === 'points' ? 1 : 0)} ${unit === 'points' ? 'pt' : '%'}`
}

const withLevel = (level: DoraLevel | null, delta: string) => (level ? `${level} · ${delta}` : delta)

const trend = (current: number | null, previous: number | null, better: 'up' | 'down') => {
  if (current === null || previous === null || current === previous) return undefined
  return current > previous === (better === 'up') ? ('ok' as const) : ('fail' as const)
}

export default function Insights() {
  const [days, setDays] = useState(30)
  const [custom, setCustom] = useState<{ from: string; to: string } | null>(null)
  const [environment, setEnvironment] = useState<Environment | 'all'>('all')
  const [service, setService] = useState('all')
  const [selection, setSelection] = useState<{ kind: 'period' | 'service'; key: string } | null>(null)

  const today = format(new Date(), 'yyyy-MM-dd')
  const { start, end, length } = useMemo(() => {
    const valid = custom?.from && custom.to && custom.from <= custom.to
    const last = valid ? new Date(`${custom.to}T00:00`) : new Date(`${today}T00:00`)
    const first = valid ? new Date(`${custom.from}T00:00`) : subDays(last, days - 1)
    return { start: first, end: endOfDay(last), length: differenceInCalendarDays(last, first) + 1 }
  }, [custom, days, today])

  // The period and the one before it, in one request.
  const { data, isLoading, isError } = useQuery({
    queryKey: ['events', 'insights', start.toISOString(), end.toISOString(), environment, service],
    queryFn: () => eventsApi.search({
      startDate: startOfDay(subDays(start, length)).toISOString(),
      endDate: end.toISOString(),
      environment: environment === 'all' ? undefined : environment,
      service: service === 'all' ? undefined : service,
    }),
    placeholderData: keepPreviousData,
  })
  const { data: catalogData } = useQuery(catalogListQuery)

  const view = useMemo(() => {
    const current: Event[] = []
    const previous: Event[] = []
    for (const event of data?.events ?? []) {
      const date = eventStart(event)
      if (date && date <= end) (date >= start ? current : previous).push(event)
    }

    // One column per day, or per week on long periods.
    const size = length > 31 ? 7 : 1
    const buckets = Array.from({ length: Math.ceil(length / size) }, (_, i) => ({ from: addDays(start, i * size), events: [] as Event[] }))
    for (const event of current) buckets[Math.floor(differenceInCalendarDays(eventStart(event)!, start) / size)]?.events.push(event)
    const every = buckets.length > 16 ? 5 : 1

    const counts = countByType(current)
    return {
      current,
      now: periodMetrics(current),
      before: periodMetrics(previous),
      dora: doraMetrics(current, length),
      doraBefore: doraMetrics(previous, length),
      counts,
      services: serviceActivity(current),
      weekly: size === 7,
      buckets: buckets.map(({ from, events }, i) => ({
        key: format(from, 'yyyy-MM-dd'),
        label: size === 7 || buckets.length <= 8 ? format(from, 'd MMM') : i % every === 0 ? format(from, 'd') : '',
        title: size === 7 ? `Week of ${format(from, 'd MMM')}` : format(from, 'EEE d MMM'),
        counts: countByType(events),
        events,
      })),
    }
  }, [data, start, end, length])

  if (isLoading) return <Loading label="Loading insights" />

  const { now, before, services, dora, doraBefore } = view
  const top = services.slice(0, TOP_SERVICES)
  const total = view.current.length
  const bucket = selection?.kind === 'period' ? view.buckets.find((b) => b.key === selection.key) : undefined
  const selected = bucket
    ? { title: bucket.title, events: bucket.events }
    : selection?.kind === 'service'
      ? { title: selection.key, events: services.find((s) => s.name === selection.key)?.events ?? [] }
      : null
  const serviceNames = [...new Set([...(catalogData?.catalogs ?? []).map((c) => c.name), ...services.map((s) => s.name)])].sort()

  return (
    <PageBody>
      <div className="flex flex-wrap items-center gap-2.5">
        <Segmented
          label="Period"
          value={custom ? 0 : days}
          onChange={(value) => {
            setSelection(null)
            if (value) { setCustom(null); setDays(value) } else setCustom({ from: format(start, 'yyyy-MM-dd'), to: format(end, 'yyyy-MM-dd') })
          }}
          options={[...PERIODS.map((value) => ({ value, label: `${value} days` })), { value: 0, label: 'Custom' }]}
        />
        {custom && (
          <span className="flex items-center gap-1.5">
            <input type="date" aria-label="From" className="input h-8 w-auto" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
            <input type="date" aria-label="To" className="input h-8 w-auto" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
          </span>
        )}
        <Combobox ariaLabel="Environment" className="w-48" value={environment} onChange={(value) => setEnvironment(value as Environment | 'all')} options={[{ value: 'all', label: 'All environments' }, ...Object.values(Environment).map((value) => ({ value, label: getEnvironmentLabel(value)! }))]} />
        <Combobox ariaLabel="Service" className="w-56" value={service} onChange={setService} options={[{ value: 'all', label: 'All services' }, ...serviceNames.map((value) => ({ value, label: value }))]} />
        <span className="text-caption text-muted">compared with the previous {length} days</span>
      </div>
      {isError && <p role="alert" className="text-small text-status-fail">Events could not be loaded. Check that the Tracker API is reachable.</p>}

      <MetricGrid>
        <MetricTile label="Deployments" value={now.deployments} sub={deltaText(now.deployments, before.deployments, 'percent')} />
        <MetricTile label="Deployment success" value={now.successRate === null ? '—' : `${now.successRate.toFixed(1)} %`} sub={deltaText(now.successRate, before.successRate, 'points')} subTone={trend(now.successRate, before.successRate, 'up')} />
        <MetricTile label="Incident resolution" value={now.resolution === null ? '—' : formatDuration(now.resolution)} sub={now.resolution === null ? 'No closed incident with an end date' : `median · ${deltaText(now.resolution, before.resolution, 'percent')}`} subTone={trend(now.resolution, before.resolution, 'down')} />
        <MetricTile label="Production changes" value={now.productionChanges} sub={deltaText(now.productionChanges, before.productionChanges, 'percent')} />
      </MetricGrid>

      <Panel padded title="DORA · production" aside={<span className="text-caption text-muted">Levels follow the bands of the DORA reports</span>}>
        <div className="grid gap-3 sm:grid-cols-3">
          <MetricTile label="Deployment frequency" value={dora.deployments ? formatFrequency(dora.frequency) : '—'} sub={withLevel(frequencyLevel(dora.frequency), deltaText(dora.frequency, doraBefore.frequency, 'percent'))} subTone={trend(dora.frequency, doraBefore.frequency, 'up')} />
          <MetricTile label="Change failure rate" value={dora.changeFailureRate === null ? '—' : `${dora.changeFailureRate.toFixed(1)} %`} sub={dora.changeFailureRate === null ? 'No finished deployment' : withLevel(failureLevel(dora.changeFailureRate), deltaText(dora.changeFailureRate, doraBefore.changeFailureRate, 'points'))} subTone={trend(dora.changeFailureRate, doraBefore.changeFailureRate, 'down')} />
          <MetricTile label="Time to restore" value={dora.timeToRestore === null ? '—' : formatDuration(dora.timeToRestore)} sub={dora.timeToRestore === null ? 'No resolved incident with an end date' : withLevel(restoreLevel(dora.timeToRestore), `median · ${deltaText(dora.timeToRestore, doraBefore.timeToRestore, 'percent')}`)} subTone={trend(dora.timeToRestore, doraBefore.timeToRestore, 'down')} />
        </div>
        <p className="mt-3 text-caption text-muted">A change fails when its deployment fails, or when an incident hits its service within 24 hours. The lead time for changes is not shown: Tracker does not know when the code was committed.</p>
      </Panel>

      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel padded title="Evolution" aside={<><span className="text-data-sm text-muted">per {view.weekly ? 'week' : 'day'}</span><TypeLegend /></>}>
          <TypeColumns columns={view.buckets} height={170} onSelect={(key) => setSelection({ kind: 'period', key })} />
        </Panel>
        <Panel padded title="Events by type" aside={<span className="text-data-sm text-muted">{total}</span>}>
          <div className="flex flex-col gap-3">
            <div aria-hidden="true" className="flex h-4 gap-0.5 bg-raised">
              {total > 0 && TYPE_KEYS.filter((key) => view.counts[key]).map((key) => <span key={key} style={{ width: `${(view.counts[key] / total) * 100}%`, background: EVENT_TYPES[key].series }} />)}
            </div>
            {TYPE_KEYS.map((key) => (
              <div key={key} className="grid grid-cols-[12px_minmax(0,1fr)_40px_48px] items-center gap-2.5 text-[13px]">
                <span aria-hidden="true" className="h-2.5 w-2.5" style={{ background: EVENT_TYPES[key].series }} />
                <span className="text-ink-2">{EVENT_TYPES[key].plural}</span>
                <span className="text-right text-data">{view.counts[key]}</span>
                <span className="text-right text-data text-muted">{total ? Math.round((view.counts[key] / total) * 100) : 0} %</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {selected && (
        <Panel title={selected.title} aside={<><span className="text-data-sm text-muted">{selected.events.length} events</span><button type="button" aria-label="Close the list" onClick={() => setSelection(null)} className="btn-ghost ml-auto h-control-sm w-control-sm px-0"><X aria-hidden="true" className="h-4 w-4" /></button></>}>
          <div className="max-h-[420px] overflow-y-auto">
            {selected.events.length ? <EventTable events={selected.events} dated /> : <EmptyState title="Clear skies">No event over this period.</EmptyState>}
          </div>
        </Panel>
      )}

      <Panel>
        <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_72px_72px] gap-3.5 border-b border-rule px-4 py-2.5 text-label text-muted">
          <h2>Most active services</h2><span>Events</span><span className="text-right">Failures</span><span className="text-right">Incidents</span>
        </div>
        {top.length === 0 && <EmptyState title="Clear skies">No event over this period.</EmptyState>}
        {top.map((entry) => (
          <button key={entry.name} type="button" onClick={() => setSelection({ kind: 'service', key: entry.name })} className="grid w-full cursor-pointer grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_72px_72px] items-center gap-3.5 border-b border-rule px-4 py-2 text-left text-[13px] last:border-b-0 -outline-offset-2 hover:bg-raised">
            <span className="truncate font-semibold">{entry.name}</span>
            <span className="flex items-center gap-2.5"><Meter value={entry.events.length} max={top[0].events.length} /><span className="w-8 text-right text-data">{entry.events.length}</span></span>
            <span className={cn('text-right text-data', entry.failures ? 'text-status-fail' : 'text-muted')}>{entry.failures}</span>
            <span className={cn('text-right text-data', entry.incidents ? 'text-impact' : 'text-muted')}>{entry.incidents}</span>
          </button>
        ))}
      </Panel>
    </PageBody>
  )
}
