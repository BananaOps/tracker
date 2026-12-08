import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { format, isSameMonth, startOfMonth, subMonths } from 'date-fns'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Meter } from '../components/charts'
import { EventTable, EventTableHead } from '../components/event/EventRows'
import { FilterBar } from '../components/event/FilterBar'
import { EmptyState, Loading, MetricTile, PageBody, Panel } from '../components/ui/panel'
import { useEventFilters } from '../hooks/useEventFilters'
import { useNow } from '../hooks/useNow'
import { eventsApi } from '../lib/api'
import { eventStart } from '../lib/events'
import { EventType } from '../types/api'
import { cn } from '../lib/utils'

const PAGE_SIZE = 20
const MONTHS = 6
// Enough for the charts; older operations only count in the total.
const LATEST = 5000

export default function RpaUsage() {
  const now = useNow(3_600_000)
  const [page, setPage] = useState(0)

  const { data, isLoading, isError } = useQuery({
    queryKey: ['events', 'rpa_usage'],
    queryFn: () => eventsApi.search({ type: EventType.RPA_USAGE, perPage: LATEST }),
    refetchInterval: 300_000,
  })

  const operations = useMemo(() => [...(data?.events ?? [])].sort((a, b) => (eventStart(b)?.getTime() ?? 0) - (eventStart(a)?.getTime() ?? 0)), [data])
  const state = useEventFilters(operations)

  const { services, months } = useMemo(() => {
    const counts = new Map<string, number>()
    for (const operation of operations) counts.set(operation.attributes.service, (counts.get(operation.attributes.service) ?? 0) + 1)
    return {
      services: [...counts].sort((a, b) => b[1] - a[1]),
      months: Array.from({ length: MONTHS }, (_, i) => {
        const month = startOfMonth(subMonths(now, MONTHS - 1 - i))
        return { month, count: operations.filter((operation) => { const start = eventStart(operation); return !!start && isSameMonth(start, month) }).length }
      }),
    }
  }, [operations, now])

  if (isLoading) return <Loading label="Loading RPA usage" />

  const pages = Math.max(1, Math.ceil(state.filtered.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const shown = state.filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)
  const maxMonth = Math.max(1, ...months.map((m) => m.count))
  const pager = 'btn-secondary h-control-sm w-control-sm px-0'

  return (
    <PageBody>
      <div className="grid gap-3 sm:grid-cols-3">
        <MetricTile label="Operations" value={data?.totalCount ?? operations.length} sub="Since the start" />
        <MetricTile label="This month" value={months[MONTHS - 1].count} sub={`${months[MONTHS - 2].count} last month`} />
        <MetricTile label="Services" value={services.length} sub="Running robots" />
      </div>

      <div className="grid items-start gap-3 xl:grid-cols-2">
        <Panel padded title="Usage by service">
          <div className="flex max-h-[220px] flex-col gap-3 overflow-y-auto">
            {services.length === 0 && <p className="text-small text-muted">No operation yet.</p>}
            {services.map(([name, count]) => (
              <div key={name} className="grid grid-cols-[minmax(0,160px)_minmax(0,1fr)_36px_48px] items-center gap-2.5 text-[13px]">
                <span className="truncate" title={name}>{name}</span>
                <Meter value={count} max={services[0][1]} color="var(--chart-4)" />
                <span className="text-right text-data">{count}</span>
                <span className="text-right text-data text-muted">{Math.round((count / operations.length) * 100)} %</span>
              </div>
            ))}
          </div>
        </Panel>
        <Panel padded title={`Operations · last ${MONTHS} months`}>
          <div className="flex h-[130px] gap-2">
            {months.map(({ month, count }, i) => (
              <div key={month.toISOString()} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                <span className="text-data-sm text-ink-2">{count}</span>
                <span className="flex w-full flex-1 items-end border-b border-rule-strong"><span className="w-full rounded-t-[3px] bg-chart-4" style={{ height: `${(count / maxMonth) * 100}%` }} /></span>
                <span className={cn('font-mono text-[10px]', i === MONTHS - 1 ? 'font-bold text-now-text' : 'text-muted')}>{format(month, 'MMM')}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <FilterBar singleType events={operations} state={state} />
      <Panel>
        {shown.length === 0 ? (
          <EmptyState title={isError ? 'Operations could not be loaded' : 'No operation'}>{isError ? 'Check that the Tracker API is reachable.' : state.active ? 'No operation matches these filters.' : 'Robot runs show up here.'}</EmptyState>
        ) : (
          <>
            <EventTableHead dated />
            <EventTable events={shown} list={state.filtered} dated />
          </>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-end gap-2 border-t border-rule px-4 py-2">
            <span className="text-data-sm text-muted">page {current + 1} of {pages}</span>
            <button type="button" aria-label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)} className={pager}><ChevronLeft aria-hidden="true" className="h-4 w-4" /></button>
            <button type="button" aria-label="Next page" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className={pager}><ChevronRight aria-hidden="true" className="h-4 w-4" /></button>
          </div>
        )}
      </Panel>
    </PageBody>
  )
}
