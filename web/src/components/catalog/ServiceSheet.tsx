import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, subDays } from 'date-fns'
import { BookOpen, ExternalLink, Github, Lock, Pencil, Trash2 } from 'lucide-react'
import { catalogApi, eventsApi, locksApi } from '@/lib/api'
import { buildGraph, impactOf, isDeliverable, rankByImpact } from '@/lib/architecture'
import { useCan } from '@/contexts/auth'
import { apiErrorMessage } from '@/lib/errors'
import { eventStart, isInFlight, isRunning } from '@/lib/events'
import { getEnvironmentLabel } from '@/lib/eventUtils'
import { periodMetrics } from '@/lib/insights'
import { catalogListQuery } from '@/lib/queries'
import { toTypeKey } from '@/lib/status'
import { cn } from '@/lib/utils'
import { useNow } from '@/hooks/useNow'
import { Platform, SLALevel, type Catalog, type VulnerabilitySummary } from '@/types/api'
import ServiceMap from '../architecture/ServiceMap'
import { EventLines, EventTable, EventTableHead } from '../event/EventRows'
import { SlaStamp } from '../SlaStamp'
import Toast from '../Toast'
import ConfirmDialog from '../ui/confirm-dialog'
import { Avatar, EmptyState, LiveDot, Loading, MetricGrid, MetricTile, Panel, ViewTabs } from '../ui/panel'
import InfrastructureList from './InfrastructureList'
import VersionList from './VersionList'
import { getCatalogTypeLabel, getCommunicationChannelIcon, getCommunicationChannelLabel, getDashboardIcon, getDashboardLabel, getLanguageIcon, getLanguageLabel, getPlatformIcon, getPlatformLabel } from './visuals'

const DAYS = 30
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`
const servicePath = (name: string) => `/catalog/${encodeURIComponent(name)}`

export type ServiceTab = 'overview' | 'dependencies' | 'events' | 'versions' | 'infrastructure'

function ResourceLink({ href, icon, label, detail }: { href: string; icon: ReactNode; label: string; detail: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" title={detail} className="flex min-w-0 items-center gap-2.5 border border-rule px-2.5 py-2 hover:bg-raised">
      <span aria-hidden="true" className="flex w-4 shrink-0 justify-center text-ink-2">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col"><span className="truncate text-[13px] font-medium">{label}</span><span className="truncate text-xs text-muted">{detail}</span></span>
      <ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0 text-muted" />
    </a>
  )
}

const SEVERITIES = [
  { key: 'criticalCount', label: 'Critical', tone: 'text-impact' },
  { key: 'highCount', label: 'High', tone: 'text-status-fail' },
  { key: 'mediumCount', label: 'Medium', tone: 'text-status-warn' },
  { key: 'lowCount', label: 'Low', tone: 'text-ink-2' },
] as const

function Vulnerabilities({ summary }: { summary: VulnerabilitySummary }) {
  return (
    <Panel padded title="Vulnerabilities" aside={summary.lastUpdated && <span className="text-data-sm text-muted">{format(new Date(summary.lastUpdated), 'd MMM yyyy')}</span>}>
      <div className="grid grid-cols-4 border border-rule">
        {SEVERITIES.map(({ key, label, tone }) => (
          <div key={key} className="flex flex-col gap-0.5 border-r border-rule px-3 py-2 last:border-r-0">
            <span className="text-[11px] text-muted">{label}</span>
            <span className={cn('text-display', summary[key] ? tone : 'text-muted')}>{summary[key] ?? 0}</span>
          </div>
        ))}
      </div>
      {!!summary.sources?.length && (
        <p className="pt-2.5 text-xs text-muted">
          Reported by{' '}
          {summary.sources.map((source, i) => (
            <span key={source.name}>{i > 0 && ', '}{source.url ? <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-ink-2 underline underline-offset-2 hover:text-ink">{source.name}</a> : source.name}</span>
          ))}
        </p>
      )}
    </Panel>
  )
}

function ServiceLinks({ title, names, known, empty }: { title: string; names: string[]; known: Map<string, Catalog>; empty: string }) {
  return (
    <Panel title={title} aside={<span className="text-data-sm text-muted">{names.length}</span>}>
      {names.length === 0 && <p className="px-4 py-3 text-small text-muted">{empty}</p>}
      {names.map((name) => {
        const entry = known.get(name)
        const className = 'flex items-center gap-2.5 border-b border-rule px-4 py-2 text-[13px] last:border-b-0'
        const content = <><span className="min-w-0 flex-1 truncate font-semibold">{name}</span><span className="text-xs text-muted">{entry ? entry.owner || 'No owner' : 'Not in the catalog'}</span>{entry?.sla?.level && <SlaStamp level={entry.sla.level} />}</>
        return entry ? <Link key={name} to={servicePath(name)} className={cn(className, '-outline-offset-2 hover:bg-raised')}>{content}</Link> : <div key={name} className={className}>{content}</div>
      })}
    </Panel>
  )
}

interface ServiceSheetProps {
  name: string
  initialTab?: ServiceTab
  /** Full page and close buttons of the drawer. */
  controls?: ReactNode
  onDeleted: () => void
}

/** Everything about one catalog entry. Mount it with a key per service. */
export default function ServiceSheet({ name, initialTab = 'overview', controls, onDeleted }: ServiceSheetProps) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const now = useNow()
  const canEdit = useCan('catalog:write', name)
  const [tab, setTab] = useState<ServiceTab>(initialTab)
  const [deleting, setDeleting] = useState(false)
  const [toast, setToast] = useState<{ message: string; tone?: 'error' } | null>(null)

  const { data, isLoading } = useQuery(catalogListQuery)
  const { data: eventsData } = useQuery({
    queryKey: ['events', 'service', name],
    queryFn: () => {
      const today = new Date()
      return eventsApi.search({ service: name, startDate: subDays(today, DAYS).toISOString(), endDate: today.toISOString() })
    },
    refetchInterval: 30_000,
  })
  const { data: locksData } = useQuery({ queryKey: ['event-locks'], queryFn: () => locksApi.list() })

  const known = useMemo(() => new Map((data?.catalogs ?? []).map((entry) => [entry.name, entry])), [data])
  const graph = useMemo(() => buildGraph(data?.catalogs ?? []), [data])
  const radius = useMemo(() => new Map(rankByImpact(graph).map((impact) => [impact.name, impact.affected.length])), [graph])
  const impact = useMemo(() => impactOf(graph, name), [graph, name])
  const events = useMemo(() => [...(eventsData?.events ?? [])].sort((a, b) => (eventStart(b)?.getTime() ?? 0) - (eventStart(a)?.getTime() ?? 0)), [eventsData])
  const service = known.get(name)

  const onError = (fallback: string) => (err: unknown) => setToast({ message: apiErrorMessage(err, fallback), tone: 'error' })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['catalog'] })

  const update = useMutation({
    mutationFn: ({ catalog }: { catalog: Catalog; message: string }) => catalogApi.createOrUpdate(catalog),
    onSuccess: (_, { message }) => setToast({ message }),
    onError: onError('The service could not be updated'),
    onSettled: refresh,
  })
  const updateVersions = useMutation({
    mutationFn: ({ versions, latest, reference }: { versions: string[]; latest?: string; reference?: string }) => catalogApi.updateVersions(name, versions, latest, reference),
    onSuccess: () => setToast({ message: 'Versions updated' }),
    onError: onError('The versions could not be updated'),
    onSettled: refresh,
  })
  const remove = useMutation({
    mutationFn: () => catalogApi.delete(name),
    onSuccess: () => { refresh(); onDeleted() },
    onError: onError('The service could not be deleted'),
  })

  if (isLoading) return <Loading label="Loading service" />
  if (!service) {
    return (
      <div className="flex flex-col">
        <div className="flex justify-end p-3">{controls}</div>
        <EmptyState title="Service not found"><Link to="/catalog" className="underline underline-offset-2">Back to the catalog</Link></EmptyState>
      </div>
    )
  }

  const deliverable = isDeliverable(service)
  const incidents = events.filter((event) => toTypeKey(event.attributes.type) === 'incident')
  const ongoing = events.filter((event) => isInFlight(event, now) || (toTypeKey(event.attributes.type) === 'incident' && isRunning(event, now)))
  const locks = (locksData?.locks ?? []).filter((lock) => lock.service === name)
  const metrics = periodMetrics(events)
  // Projects that declare the deliverable, with or without a version.
  const users = [...known.values()].flatMap((entry) => {
    const used = entry.usedDeliverables?.find((item) => item.name === name)
    return used || graph.deliverables.get(entry.name)?.has(name) ? [{ name: entry.name, version: used?.versionUsed }] : []
  })
  const needs = [...(graph.needs.get(name) ?? [])].sort()
  const usedBy = [...(graph.usedBy.get(name) ?? [])].sort()
  const usedDeliverables = [
    ...(service.usedDeliverables ?? []).map((item) => ({ name: item.name, version: item.versionUsed })),
    ...[...(graph.deliverables.get(name) ?? [])].filter((item) => !service.usedDeliverables?.some((used) => used.name === item)).map((item) => ({ name: item, version: undefined })),
  ]
  const resources = service.infrastructureResources ?? []
  const channels = service.communicationChannels ?? []
  const dashboards = service.dashboardLinks ?? []
  const hasLinks = !!service.repository || !!service.link || channels.length > 0 || dashboards.length > 0
  const sla = service.sla?.level && service.sla.level !== SLALevel.UNSPECIFIED ? service.sla : undefined

  const tabs: { value: ServiceTab; label: string; count?: number }[] = [
    { value: 'overview', label: 'Overview' },
    deliverable ? { value: 'dependencies', label: 'Used by', count: users.length } : { value: 'dependencies', label: 'Dependencies', count: needs.length + usedBy.length },
    { value: 'events', label: 'Events', count: events.length },
    ...(deliverable ? [{ value: 'versions' as const, label: 'Versions', count: service.availableVersions?.length ?? 0 }] : []),
    ...(!deliverable || resources.length > 0 ? [{ value: 'infrastructure' as const, label: 'Infrastructure', count: resources.length }] : []),
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-rule bg-surface px-5 pt-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5"><h1 className="text-title [overflow-wrap:anywhere]">{service.name}</h1>{sla && <SlaStamp level={sla.level} />}</div>
            <p className={cn('text-small', service.description ? 'text-ink-2' : 'text-muted')}>{service.description || 'No description.'}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {canEdit && (
              <>
                <button type="button" className="btn-secondary" onClick={() => navigate(`/catalog/edit/${encodeURIComponent(name)}`)}><Pencil aria-hidden="true" className="h-3.5 w-3.5" />Edit</button>
                <button type="button" aria-label="Delete the service" title="Delete" disabled={remove.isPending} className="btn-ghost w-control-md px-0" onClick={() => setDeleting(true)}><Trash2 aria-hidden="true" className="h-4 w-4" /></button>
              </>
            )}
            {controls}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-3 text-[13px] text-ink-2">
          <span className="flex items-center gap-2"><Avatar name={service.owner} className="h-[22px] w-[22px] text-[9px]" />{service.owner || 'No owner'}</span>
          <span>{getCatalogTypeLabel(service.type)}</span>
          <span className="flex items-center gap-1.5">{getLanguageIcon(service.languages)}{getLanguageLabel(service.languages)}</span>
          {service.platform && service.platform !== Platform.UNSPECIFIED && <span className="flex items-center gap-1.5">{getPlatformIcon(service.platform)}{getPlatformLabel(service.platform)}</span>}
        </div>
        <ViewTabs label="Service sections" className="-mx-3 mt-2 border-b-0" tabs={tabs} value={tab} onChange={setTab} />
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-5">
        {(ongoing.length > 0 || locks.length > 0) && (
          <Panel title="Right now" aside={<LiveDot tone={incidents.some((event) => isRunning(event, now)) ? 'critical' : 'live'} />} className="shrink-0">
            {locks.map((lock) => (
              <Link key={lock.id} to="/locks" className="flex items-center gap-2.5 border-b border-rule px-4 py-2.5 text-[13px] last:border-b-0 hover:bg-raised">
                <Lock aria-hidden="true" className="h-4 w-4 shrink-0 text-status-warn" />
                <span><b className="font-semibold">Locked</b> in {getEnvironmentLabel(lock.environment) ?? 'every environment'} by {lock.who}</span>
              </Link>
            ))}
            {ongoing.length > 0 && <EventLines events={ongoing.slice(0, 5)} meta="status" dateFormat={(date) => format(date, 'd MMM HH:mm')} />}
          </Panel>
        )}

        {tab === 'overview' && (
          <>
            <MetricGrid className="shrink-0">
              <MetricTile label="Version" value={<span className="block truncate text-display-lg normal-case!" title={service.version}>{service.version || '—'}</span>} sub={service.referenceVersion ? `Reference ${service.referenceVersion}` : undefined} />
              {deliverable ? (
                <MetricTile label="Used by" value={users.length} sub={plural(users.length, 'project')} onClick={() => setTab('dependencies')} />
              ) : (
                <MetricTile label="If it fails" value={impact.affected.length} tone={impact.affected.length ? 'critical' : undefined} sub={impact.critical ? `${impact.critical} with a critical SLA` : `${plural(impact.affected.length, 'service')} affected`} onClick={() => setTab('dependencies')} />
              )}
              <MetricTile label={`Deployments · ${DAYS} d`} value={metrics.deployments} sub={metrics.successRate === null ? 'None finished' : `${Math.round(metrics.successRate)} % successful`} onClick={() => setTab('events')} />
              <MetricTile label={`Incidents · ${DAYS} d`} value={incidents.length} sub={`${incidents.filter((event) => isRunning(event, now)).length} open`} onClick={() => setTab('events')} />
            </MetricGrid>

            <div className="grid shrink-0 items-start gap-3.5 lg:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-3.5">
                <Panel padded title="Links and contacts">
                  {hasLinks ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {service.repository && <ResourceLink href={service.repository} icon={<Github className="h-4 w-4" />} label="Repository" detail={service.repository.replace(/^https?:\/\//, '')} />}
                      {service.link && <ResourceLink href={service.link} icon={<BookOpen className="h-4 w-4" />} label="Documentation" detail={service.link.replace(/^https?:\/\//, '')} />}
                      {channels.map((channel, i) => <ResourceLink key={`c${i}`} href={channel.url} icon={getCommunicationChannelIcon(channel.type)} label={channel.name} detail={channel.description || getCommunicationChannelLabel(channel.type)} />)}
                      {dashboards.map((dashboard, i) => <ResourceLink key={`d${i}`} href={dashboard.url} icon={getDashboardIcon(dashboard.type)} label={dashboard.name} detail={dashboard.description || getDashboardLabel(dashboard.type)} />)}
                    </div>
                  ) : (
                    <p className="text-small text-muted">No link. Add a repository or a team channel with Edit.</p>
                  )}
                </Panel>
                <Panel title="Latest events">
                  {events.length ? <EventLines events={events.slice(0, 5)} meta="status" dateFormat={(date) => format(date, 'd MMM')} /> : <p className="px-4 py-3 text-small text-muted">No event in the last {DAYS} days.</p>}
                </Panel>
              </div>
              <div className="flex min-w-0 flex-col gap-3.5">
                {sla && (
                  <Panel padded title="Service level" aside={<SlaStamp level={sla.level} />}>
                    <p className="text-small text-ink-2">
                      {[sla.uptimePercentage ? `${sla.uptimePercentage} % uptime` : '', sla.responseTimeMs ? `response under ${sla.responseTimeMs} ms` : ''].filter(Boolean).join(' · ') || 'No target set.'}
                    </p>
                    {sla.description && <p className="pt-1 text-small text-muted">{sla.description}</p>}
                  </Panel>
                )}
                {service.vulnerabilitySummary && <Vulnerabilities summary={service.vulnerabilitySummary} />}
              </div>
            </div>
          </>
        )}

        {tab === 'dependencies' && deliverable && (
          <Panel title="Projects using it">
            {users.length === 0 && <EmptyState title="No project">No project declares this deliverable.</EmptyState>}
            {users.map((user) => (
              <Link key={user.name} to={servicePath(user.name)} className="flex items-center justify-between border-b border-rule px-4 py-2 text-[13px] last:border-b-0 -outline-offset-2 hover:bg-raised">
                <span className="font-semibold">{user.name}</span><span className="text-data text-ink-2">{user.version ?? 'version not declared'}</span>
              </Link>
            ))}
          </Panel>
        )}

        {tab === 'dependencies' && !deliverable && (
          <>
            {radius.has(name) && (
              <Panel title="Impact map" className="shrink-0" aside={<Link to={`/catalog/dependencies?service=${encodeURIComponent(name)}`} className="ml-auto text-xs text-ink-2 underline underline-offset-2 hover:text-ink">Open in Architecture</Link>}>
                <div className="h-[340px]"><ServiceMap graph={graph} radius={radius} selected={impact} incidents={new Set(ongoing.length && incidents.some((event) => isRunning(event, now)) ? [name] : [])} onSelect={(next) => { if (next !== name && known.has(next)) navigate(servicePath(next)) }} /></div>
              </Panel>
            )}
            <div className="grid shrink-0 items-start gap-3.5 lg:grid-cols-2">
              <ServiceLinks title="Depends on it" names={usedBy} known={known} empty="No declared service depends on it." />
              <ServiceLinks title="It needs" names={needs} known={known} empty="It depends on no other service." />
            </div>
            <Panel title="Deliverables" className="shrink-0" aside={<span className="text-data-sm text-muted">{usedDeliverables.length}</span>}>
              {usedDeliverables.length === 0 && <p className="px-4 py-3 text-small text-muted">No library, chart or image declared.</p>}
              {usedDeliverables.map((item) => {
                const reference = known.get(item.name)?.referenceVersion
                return (
                  <div key={item.name} className="flex items-center gap-3 border-b border-rule px-4 py-2 text-[13px] last:border-b-0">
                    {known.has(item.name) ? <Link to={servicePath(item.name)} className="font-semibold underline-offset-2 hover:underline">{item.name}</Link> : <span className="font-semibold">{item.name}</span>}
                    <span className="ml-auto text-data text-ink-2">{item.version ?? 'version not declared'}</span>
                    {reference && item.version && reference !== item.version && <span className="text-data text-status-warn">reference {reference}</span>}
                  </div>
                )
              })}
            </Panel>
          </>
        )}

        {tab === 'events' && (
          <Panel title={`Last ${DAYS} days`} className="shrink-0" aside={<Link to={`/events/timeline?service=${encodeURIComponent(name)}&days=90`} className="ml-auto text-xs text-ink-2 underline underline-offset-2 hover:text-ink">90 days in Timeline</Link>}>
            {events.length ? <><EventTableHead dated /><EventTable events={events} dated /></> : <EmptyState title="Clear skies">No event on this service.</EmptyState>}
          </Panel>
        )}

        {tab === 'versions' && <VersionList readOnly={!canEdit} catalog={service} saving={updateVersions.isPending} onChange={(versions, latest, reference) => updateVersions.mutate({ versions, latest, reference })} />}

        {tab === 'infrastructure' && (
          <InfrastructureList readOnly={!canEdit} resources={resources} saving={update.isPending} onChange={(infrastructureResources, message) => update.mutate({ catalog: { ...service, infrastructureResources }, message })} />
        )}
      </div>

      {deleting && (
        <ConfirmDialog title="Delete service" action="Delete" onClose={() => setDeleting(false)} onConfirm={() => { setDeleting(false); remove.mutate() }}>
          <b className="text-ink">{name}</b> leaves the catalog with its SLA, contacts, dependencies and infrastructure. This cannot be undone.
          {impact.affected.length > 0 && <> {plural(impact.direct, 'service')} still {impact.direct === 1 ? 'depends' : 'depend'} on it.</>}
        </ConfirmDialog>
      )}
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </div>
  )
}
