import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Meter } from '../components/charts'
import ImpactPanel from '../components/architecture/ImpactPanel'
import ServiceMap from '../components/architecture/ServiceMap'
import Combobox from '../components/Combobox'
import { SlaStamp } from '../components/SlaStamp'
import { Cell, DataTable, Row, RowButton } from '../components/ui/data-table'
import { EmptyState, LiveDot, Loading, PageBody, Panel, Segmented } from '../components/ui/panel'
import { useNow } from '../hooks/useNow'
import { useRecentEvents } from '../hooks/useRecentEvents'
import { buildGraph, rankByImpact } from '../lib/architecture'
import { isRunning } from '../lib/events'
import { catalogListQuery } from '../lib/queries'
import { toTypeKey } from '../lib/status'
import { cn } from '../lib/utils'

const TOP = 10

/** Who depends on whom, and what falls with a service. The selection lives in the URL (?service=…). */
export default function Architecture() {
  const now = useNow()
  const [params, setParams] = useSearchParams()
  const { data, isLoading, isError } = useQuery(catalogListQuery)
  const { data: recent } = useRecentEvents()

  const graph = useMemo(() => buildGraph(data?.catalogs ?? []), [data])
  const ranking = useMemo(() => rankByImpact(graph), [graph])
  const radius = useMemo(() => new Map(ranking.map((impact) => [impact.name, impact.affected.length])), [ranking])
  const events = useMemo(() => recent?.events ?? [], [recent])
  const incidents = useMemo(
    () => new Set(events.filter((event) => toTypeKey(event.attributes.type) === 'incident' && isRunning(event, now)).map((event) => event.attributes.service)),
    [events, now],
  )

  const view = params.get('view') === 'list' ? 'list' : 'map'
  const name = params.get('service') ?? ''
  const selected = useMemo(() => ranking.find((impact) => impact.name === name) ?? null, [ranking, name])

  const update = useCallback(
    (key: string, value: string) =>
      setParams((current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      }),
    [setParams],
  )
  const select = useCallback((service: string) => update('service', service), [update])

  if (isLoading) return <Loading label="Loading architecture" />

  const isolated = [...graph.services.keys()].filter((service) => !radius.has(service)).sort()

  if (ranking.length === 0) {
    return (
      <PageBody>
        <Panel>
          <EmptyState title={isError ? 'The catalog could not be loaded' : 'No dependency yet'}>
            {isError ? 'Check that the Tracker API is reachable.' : 'Declare what each service depends on in its catalog sheet to draw the map.'}
          </EmptyState>
        </Panel>
      </PageBody>
    )
  }

  return (
    <PageBody className="flex-1 xl:min-h-0">
      <div className="flex flex-wrap items-center gap-2.5">
        <Combobox ariaLabel="Service" className="w-72" placeholder="Choose a service" value={selected?.name ?? ''} onChange={select} options={[{ value: '', label: 'All services' }, ...[...radius.keys()].sort().map((value) => ({ value, label: value }))]} />
        <Segmented label="View" value={view} onChange={(value) => update('view', value === 'list' ? 'list' : '')} options={[{ value: 'map', label: 'Map' }, { value: 'list', label: 'List' }]} />
        <span className="ml-auto flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-ink-2">
          {view === 'map' && <span>A <span aria-hidden="true">→</span><span className="sr-only">to</span> B: A depends on B</span>}
          <span className="flex items-center gap-1.5"><LiveDot tone="critical" />Open incident</span>
        </span>
      </div>

      <div className="grid min-h-0 flex-1 gap-3.5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel className="min-h-[520px] overflow-auto">
          {view === 'map' ? (
            <div className="h-full min-h-[520px]"><ServiceMap graph={graph} radius={radius} selected={selected} incidents={incidents} onSelect={select} /></div>
          ) : (
            <DataTable columns={['Service', 'Owner', 'SLA', 'Affected', 'Directly', 'Critical', 'Needs']}>
              {ranking.map((impact) => (
                <Row key={impact.name} onClick={() => select(impact.name)} className={cn(impact === selected && 'bg-selected shadow-[inset_3px_0_0_var(--now)]')}>
                  <Cell><span className="flex items-center gap-2">{incidents.has(impact.name) && <LiveDot tone="critical" />}<RowButton onClick={() => select(impact.name)}>{impact.name}</RowButton></span></Cell>
                  <Cell className="text-ink-2">{impact.catalog ? impact.catalog.owner || '—' : 'Not in the catalog'}</Cell>
                  <Cell><SlaStamp level={impact.catalog?.sla?.level} /></Cell>
                  <Cell className={cn('text-data', impact.affected.length ? 'text-impact' : 'text-muted')}>{impact.affected.length}</Cell>
                  <Cell className="text-data text-ink-2">{impact.direct}</Cell>
                  <Cell className="text-data text-ink-2">{impact.critical}</Cell>
                  <Cell className="text-data text-ink-2">{impact.needs.length}</Cell>
                </Row>
              ))}
            </DataTable>
          )}
        </Panel>

        <Panel className="xl:overflow-y-auto">
          {selected ? (
            <ImpactPanel key={selected.name} impact={selected} graph={graph} events={events} now={now} onSelect={select} onClose={() => select('')} />
          ) : (
            <div className="flex flex-col gap-3 p-4">
              <div>
                <h2 className="text-display-sm">Widest impact</h2>
                <p className="text-small text-muted">Services that fail with each one. Select a service to see its impact and what it needs.</p>
              </div>
              <div className="-mx-4 border-y border-rule">
                {ranking.slice(0, TOP).map((impact) => (
                  <button key={impact.name} type="button" onClick={() => select(impact.name)} className="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_90px_24px] items-center gap-2.5 border-b border-rule px-4 py-2 text-left text-[13px] last:border-b-0 -outline-offset-2 hover:bg-raised">
                    <span className="flex min-w-0 items-center gap-2">{incidents.has(impact.name) && <LiveDot tone="critical" />}<span className="truncate font-semibold">{impact.name}</span></span>
                    <Meter value={impact.affected.length} max={ranking[0].affected.length} color="var(--chart-2)" />
                    <span className="text-right text-data">{impact.affected.length}</span>
                  </button>
                ))}
              </div>
              {isolated.length > 0 && (
                <details className="text-small text-ink-2">
                  <summary className="cursor-pointer">{isolated.length} without a declared dependency</summary>
                  <p className="pt-2 text-muted">{isolated.join(', ')}</p>
                </details>
              )}
            </div>
          )}
        </Panel>
      </div>
    </PageBody>
  )
}
