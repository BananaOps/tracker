import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { addDays, endOfDay, format, isSameDay, startOfDay } from 'date-fns'
import { ArrowRight, CalendarDays, ChartGantt, Orbit } from 'lucide-react'
import { EventTypeIcon } from '../components/event/EventTypeIcon'
import { EnvStamp, ImpactMark, PriorityStamp, StatusStamp } from '../components/event/Stamps'
import { Cell, DataTable, Row, RowButton } from '../components/ui/data-table'
import { EmptyState, LiveDot, Loading, MetricGrid, MetricTile, PageBody, Panel } from '../components/ui/panel'
import { useCan } from '../contexts/auth'
import { useEventSheet } from '../contexts/eventSheet'
import { useNow } from '../hooks/useNow'
import { useRecentEvents } from '../hooks/useRecentEvents'
import { eventStart, eventWindow, findConflicts } from '../lib/events'
import { getEnvironmentLabel, getStatusLabel } from '../lib/eventUtils'
import { catalogListQuery } from '../lib/queries'
import { EVENT_TYPES, toPriorityLevel, toStatusFamily, toTypeKey } from '../lib/status'
import { layoutBars, toBar, type Bar } from '../lib/streamline'
import { cn } from '../lib/utils'
import { Environment, type Event } from '../types/api'

const REFRESH = 30_000
const LATEST = 8
const HOURS = [0, 4, 8, 12, 16, 20]
const TRACK = 28
const LABEL = 150
// A shorter bar is drawn this wide (share of the day), to fit its icon.
const MIN_WIDTH = 0.025

// Display order. Production and pre-production are always shown.
const ENVIRONMENTS: string[] = [
  Environment.PRODUCTION, Environment.PREPRODUCTION, Environment.RECETTE, Environment.UAT,
  Environment.TNR, Environment.INTEGRATION, Environment.DEVELOPMENT, Environment.MCO,
]
const ALWAYS_SHOWN = 2

const byStart = (a: Event, b: Event) => (eventStart(a)?.getTime() ?? 0) - (eventStart(b)?.getTime() ?? 0)

const isHighImpact = (event: Event) => {
  const level = toPriorityLevel(event.attributes.priority)
  return level === 1 || level === 2 || !!event.attributes.impact
}

/** When the data was fetched, and the seconds left before the next refresh. */
function Refresh({ updatedAt }: { updatedAt: number }) {
  const now = useNow(1000)
  const left = Math.max(0, Math.ceil((updatedAt + REFRESH - now.getTime()) / 1000))
  return (
    <p className="flex items-center justify-end gap-2 text-data-sm text-muted">
      Updated {format(updatedAt, 'HH:mm:ss')}
      <span className="inline-flex items-center gap-1.5 border border-rule bg-surface px-1.5"><LiveDot />{left}s</span>
    </p>
  )
}

/** The day of each environment, from 00:00 to 24:00. */
function OperationalWindow({ events, now }: { events: Event[]; now: Date }) {
  const { selectedId, openEvent } = useEventSheet()
  const dayStart = startOfDay(now)
  const dayMs = addDays(dayStart, 1).getTime() - dayStart.getTime()
  const percent = (date: Date) => Math.min(100, Math.max(0, ((date.getTime() - dayStart.getTime()) / dayMs) * 100))

  const lanes = ENVIRONMENTS.map((env) => {
    const bars = events
      .filter((event) => String(event.attributes.environment ?? '').toLowerCase() === env)
      .map((event) => toBar(event, now))
      .filter((bar): bar is Omit<Bar, 'track'> => bar !== null)
    return { env, bars: layoutBars(bars, dayMs * MIN_WIDTH) }
  }).filter((lane, i) => i < ALWAYS_SHOWN || lane.bars.length > 0)

  return (
    <div className="overflow-x-auto">
      <div className="relative min-w-[820px]">
        <div aria-hidden="true" className="relative h-7 border-b border-rule" style={{ marginLeft: LABEL }}>
          {HOURS.map((hour) => <span key={hour} className="absolute top-1.5 pl-1.5 text-data-sm text-muted" style={{ left: `${(hour / 24) * 100}%` }}>{String(hour).padStart(2, '0')}:00</span>)}
        </div>
        {lanes.map(({ env, bars }) => {
          const tracks = Math.max(0, ...bars.map((bar) => bar.track)) + 1
          return (
            <div key={env} className="grid border-b border-rule last:border-b-0" style={{ gridTemplateColumns: `${LABEL}px minmax(0,1fr)`, height: tracks * TRACK + 12 }}>
              <span className="flex items-center px-4"><EnvStamp env={env} /></span>
              <span className="relative overflow-hidden">
                {HOURS.map((hour) => <span key={hour} aria-hidden="true" className="absolute inset-y-0 w-px bg-rule" style={{ left: `${(hour / 24) * 100}%` }} />)}
                {bars.map(({ event, start, end, planned, track }) => {
                  const type = EVENT_TYPES[toTypeKey(event.attributes.type)]
                  const left = percent(start)
                  const last = planned ?? end
                  const label = `${event.title} · ${getStatusLabel(event.attributes.status)} · ${format(start, 'HH:mm')} → ${format(last, isSameDay(last, start) ? 'HH:mm' : 'd MMM HH:mm')}`
                  return (
                    <button
                      key={event.metadata?.id ?? `${event.title}-${start.toISOString()}`}
                      type="button"
                      title={label}
                      aria-label={label}
                      onClick={() => openEvent(event, events)}
                      className={cn(
                        'absolute flex h-[22px] cursor-pointer items-center gap-1 overflow-hidden whitespace-nowrap border px-1 text-[11px] font-semibold text-ink hover:brightness-110',
                        toStatusFamily(event.attributes.status) === 'plan' ? 'border-dashed bg-surface' : type.tint,
                        selectedId && selectedId === event.metadata?.id && 'outline-2 outline-now',
                      )}
                      style={{ top: track * TRACK + 9, left: `min(${left}%, ${100 - MIN_WIDTH * 100}%)`, width: `${Math.max(MIN_WIDTH * 100, percent(last) - left)}%`, borderColor: type.color }}
                    >
                      <EventTypeIcon type={event.attributes.type} size={13} />
                      <span className="truncate">{event.title}</span>
                    </button>
                  )
                })}
              </span>
            </div>
          )
        })}
        <span aria-hidden="true" className="pointer-events-none absolute bottom-0 top-5 w-0.5 bg-now" style={{ left: `calc(${LABEL}px + (100% - ${LABEL}px) * ${percent(now) / 100})` }}>
          <span className="absolute -left-5 -top-4 bg-now px-1 font-mono text-[10px] font-bold leading-4 text-on-now">{format(now, 'HH:mm')}</span>
        </span>
      </div>
    </div>
  )
}

function Shortcut({ to, icon, label, description, badge }: { to: string; icon: ReactNode; label: string; description: string; badge?: string }) {
  return (
    <Link to={to} className="flex items-center gap-3.5 border border-rule bg-surface px-4 py-3.5 transition-colors hover:bg-raised">
      <span aria-hidden="true" className="text-ink-2">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-display-sm">{label}</span>
        <span className="truncate text-caption text-muted">{description}</span>
      </span>
      {badge && <span className="whitespace-nowrap text-data-sm text-ink-2">{badge}</span>}
      <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" />
    </Link>
  )
}

export default function Dashboard() {
  const now = useNow()
  const { openEvent } = useEventSheet()
  const { data, isLoading, isError, dataUpdatedAt } = useRecentEvents(REFRESH)
  const canReadCatalog = useCan('catalog:read')
  const { data: catalog } = useQuery({ ...catalogListQuery, enabled: canReadCatalog })

  const view = useMemo(() => {
    const events = [...(data?.events ?? [])].sort(byStart)
    const today = events.filter((event) => { const start = eventStart(event); return !!start && start >= startOfDay(now) && start <= endOfDay(now) })
    const upcoming = events.filter((event) => { const start = eventStart(event); return !!start && start > now })
    return {
      today,
      latest: today.slice(-LATEST).reverse(),
      ongoing: today.filter((event) => toStatusFamily(event.attributes.status) === 'run').length,
      planned: today.filter((event) => toStatusFamily(event.attributes.status) === 'plan').length,
      highImpact: today.filter(isHighImpact).length,
      conflicts: findConflicts(today).length,
      // The next event that matters: P3 and above, or with an impact.
      next: upcoming.find((event) => isHighImpact(event) || toPriorityLevel(event.attributes.priority) === 3) ?? upcoming[0],
    }
  }, [data, now])

  if (isLoading) return <Loading label="Loading dashboard" />
  if (isError && !data) return <PageBody><Panel><EmptyState title="Events could not be loaded">Check that the Tracker API is reachable. The page retries on its own.</EmptyState></Panel></PageBody>

  const { today, latest, next } = view
  const nextStart = next && eventStart(next)

  return (
    <PageBody>
      <Refresh updatedAt={dataUpdatedAt} />

      <MetricGrid>
        <MetricTile label="Ongoing interventions" value={view.ongoing} sub={`${view.planned} planned today`} />
        <MetricTile label="High impact" value={view.highImpact} tone={view.highImpact ? 'critical' : undefined} sub="P1, P2 or user impact" />
        <MetricTile label="Potential conflicts" value={view.conflicts} tone={view.conflicts ? 'critical' : undefined} sub="Service and environment overlaps" />
        <MetricTile
          label="Next critical window"
          value={nextStart ? format(nextStart, 'HH:mm') : '—'}
          sub={next && nextStart ? `${isSameDay(nextStart, now) ? '' : `${format(nextStart, 'd MMM')} · `}${next.attributes.service} · ${next.title}` : 'No upcoming event'}
          onClick={next ? () => openEvent(next) : undefined}
        />
      </MetricGrid>

      <Panel
        title="Operational window"
        aside={
          <>
            <span className="text-data-sm text-muted">00:00 → 24:00 · by environment</span>
            <Link to="/events/overlaps" className={cn('ml-auto text-xs font-semibold hover:underline', view.conflicts ? 'text-impact' : 'text-muted')}>{view.conflicts} conflict{view.conflicts === 1 ? '' : 's'}</Link>
          </>
        }
      >
        <OperationalWindow events={today} now={now} />
      </Panel>

      <Panel
        title="Events"
        aside={
          <>
            <span className="text-data-sm text-muted">latest {latest.length} of {today.length} today</span>
            <Link to="/events/timeline" className="ml-auto inline-flex items-center gap-1 text-xs text-ink-2 hover:text-ink hover:underline">View all<ArrowRight aria-hidden="true" className="h-3.5 w-3.5" /></Link>
          </>
        }
      >
        {latest.length === 0 ? <EmptyState title="Clear skies">No event today.</EmptyState> : (
          <DataTable columns={['ID', 'Prio.', 'Status', 'Title', 'Type', 'Service', 'Environment', 'Impact', 'Window']}>
            {latest.map((event, i) => {
              const { attributes: a, metadata } = event
              const span = eventWindow(event)!
              const type = EVENT_TYPES[toTypeKey(a.type)]
              return (
                <Row key={metadata?.id ?? i} onClick={() => openEvent(event, latest)}>
                  <Cell className="text-data text-muted">{metadata?.id?.slice(-6).toUpperCase()}</Cell>
                  <Cell><PriorityStamp priority={a.priority} quiet /></Cell>
                  <Cell><StatusStamp status={a.status} /></Cell>
                  <Cell className="max-w-[260px]"><RowButton onClick={() => openEvent(event, latest)}>{event.title}</RowButton></Cell>
                  <Cell><span className={cn('flex items-center gap-2', type.text)}><EventTypeIcon type={a.type} size={17} />{type.label}</span></Cell>
                  <Cell className="text-ink-2">{a.service}</Cell>
                  <Cell>{getEnvironmentLabel(a.environment) ? <EnvStamp env={a.environment} quiet /> : '—'}</Cell>
                  <Cell>{a.impact ? <ImpactMark compact /> : <span className="text-muted">—</span>}</Cell>
                  <Cell className="text-data text-ink-2">{format(span.start, 'HH:mm')}{span.end > span.start && ` → ${format(span.end, 'HH:mm')}`}</Cell>
                </Row>
              )
            })}
          </DataTable>
        )}
      </Panel>

      <div className="grid gap-3 md:grid-cols-3">
        <Shortcut to="/events/calendar" icon={<CalendarDays className="h-5 w-5" strokeWidth={1.8} />} label="Calendar" description="Interventions by day" badge={`${today.length} today`} />
        <Shortcut to="/events/streamline" icon={<ChartGantt className="h-5 w-5" strokeWidth={1.8} />} label="Streamline" description="Changes by service over time" />
        {canReadCatalog && <Shortcut to="/catalog" icon={<Orbit className="h-5 w-5" strokeWidth={1.8} />} label="Service catalog" description="Services, owners and SLA" badge={catalog ? `${catalog.totalCount ?? catalog.catalogs.length} items` : undefined} />}
      </div>
    </PageBody>
  )
}
