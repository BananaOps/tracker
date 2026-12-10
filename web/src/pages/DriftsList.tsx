import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ExternalLink } from 'lucide-react'
import { FilterBar } from '../components/event/FilterBar'
import NameDialog from '../components/event/NameDialog'
import { EnvStamp, PriorityStamp, StatusStamp } from '../components/event/Stamps'
import Toast from '../components/Toast'
import { Cell, DataTable, Row, RowButton } from '../components/ui/data-table'
import { EmptyState, Loading, MetricGrid, MetricTile, PageBody, Panel, ViewTabs } from '../components/ui/panel'
import { getJiraTicketUrl } from '../config'
import { useEventSheet } from '../contexts/eventSheet'
import { useEventFilters } from '../hooks/useEventFilters'
import { useAuth } from '../contexts/auth'
import { useNow } from '../hooks/useNow'
import { eventsApi } from '../lib/api'
import { parseTimestamp } from '../lib/dates'
import { apiErrorMessage } from '../lib/errors'
import { formatDuration } from '../lib/events'
import { EventType, Priority, Status, type Event } from '../types/api'

const RESOLVED: string[] = [Status.DONE, Status.CLOSE, Status.SUCCESS]
const UNRESOLVED = Object.values(Status).filter((status) => !RESOLVED.includes(status))
// The All tab reads the latest ones, not the whole history.
const LATEST = 500

const newestFirst = (events: Event[] = []) =>
  [...events].sort((a, b) => (parseTimestamp(b.metadata?.createdAt)?.getTime() ?? 0) - (parseTimestamp(a.metadata?.createdAt)?.getTime() ?? 0))

export default function DriftsList() {
  const queryClient = useQueryClient()
  const { openEvent } = useEventSheet()
  const now = useNow()
  const { hasPermission, inScope } = useAuth()
  const canEdit = (drift: Event) => hasPermission('event:write') && inScope(drift.attributes.service)
  const [view, setView] = useState<'active' | 'all'>('active')
  const [prompt, setPrompt] = useState<{ kind: 'done' | 'ticket'; drift: Event } | null>(null)
  const [toast, setToast] = useState<{ message: string; tone?: 'error' } | null>(null)

  const { data: activeData, isLoading, isError } = useQuery({
    queryKey: ['events', 'drifts', 'active'],
    queryFn: () => eventsApi.search({ type: EventType.DRIFT, statuses: UNRESOLVED }),
    refetchInterval: 30_000,
  })
  const { data: latestData } = useQuery({
    queryKey: ['events', 'drifts', 'latest'],
    queryFn: () => eventsApi.search({ type: EventType.DRIFT, perPage: LATEST }),
  })

  const active = useMemo(() => newestFirst(activeData?.events), [activeData])
  const latest = useMemo(() => newestFirst(latestData?.events), [latestData])
  const recorded = latestData?.totalCount ?? active.length
  const drifts = view === 'active' ? active : latest
  const state = useEventFilters(drifts)
  const critical = active.filter((drift) => drift.attributes.status === Status.ERROR || drift.attributes.priority === Priority.P1).length

  const update = useMutation({
    mutationFn: ({ drift, changes }: { drift: Event; changes: Partial<Event>; message: string }) =>
      eventsApi.update(drift.metadata!.id, { title: drift.title, attributes: drift.attributes, links: drift.links, ...changes }),
    onSuccess: (_, { message }) => setToast({ message }),
    onError: (err) => setToast({ message: apiErrorMessage(err, 'The drift could not be updated'), tone: 'error' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['events'] }),
  })

  const confirm = (value: string) => {
    if (!prompt) return
    const { drift, kind } = prompt
    if (kind === 'done') update.mutate({ drift, changes: { attributes: { ...drift.attributes, status: Status.DONE, owner: value } }, message: 'Drift marked as fixed' })
    else update.mutate({ drift, changes: { links: { ...drift.links, ticket: value } }, message: 'Ticket linked' })
    setPrompt(null)
  }

  if (isLoading) return <Loading label="Loading drifts" />

  return (
    <PageBody>
      <MetricGrid>
        <MetricTile label="Active drifts" value={active.length} sub={`${recorded} recorded`} />
        <MetricTile label="Critical" value={critical} tone={critical ? 'critical' : undefined} sub="P1 or in error" />
        <MetricTile label="Services" value={new Set(active.map((drift) => drift.attributes.service)).size} sub="With an active drift" />
        <MetricTile label="Fixed" value={isError ? '—' : Math.max(0, recorded - active.length)} sub="Done or closed" />
      </MetricGrid>

      <ViewTabs label="Drifts" value={view} onChange={setView} tabs={[{ value: 'active', label: 'Active', count: active.length }, { value: 'all', label: 'All', count: recorded }]} />
      <FilterBar singleType events={drifts} state={state} />
      {view === 'all' && recorded > latest.length && <p className="text-small text-muted">The {latest.length} latest drifts of {recorded}.</p>}

      <Panel>
        {state.filtered.length === 0 ? (
          <EmptyState title={isError ? 'Drifts could not be loaded' : 'Clear skies'}>
            {isError ? 'Check that the Tracker API is reachable.' : state.active ? 'No drift matches these filters.' : 'Every configuration matches its code.'}
          </EmptyState>
        ) : (
          <DataTable columns={['Drift', 'Service', 'Environment', 'Prio.', 'Status', 'Age', 'Ticket', '']}>
            {state.filtered.map((drift, i) => {
              const { attributes: a, links } = drift
              const created = parseTimestamp(drift.metadata?.createdAt)
              return (
                <Row key={drift.metadata?.id ?? i} onClick={() => openEvent(drift, state.filtered)}>
                  <Cell className="max-w-[320px]">
                    <RowButton onClick={() => openEvent(drift, state.filtered)}>{drift.title}</RowButton>
                    {a.message && <span className="block truncate text-xs text-muted">{a.message}</span>}
                  </Cell>
                  <Cell className="text-ink-2">{a.service}</Cell>
                  <Cell><EnvStamp env={a.environment} quiet /></Cell>
                  <Cell><PriorityStamp priority={a.priority} quiet /></Cell>
                  <Cell><StatusStamp status={a.status} /></Cell>
                  <Cell className="text-data text-ink-2">{created ? formatDuration(now.getTime() - created.getTime()) : '—'}</Cell>
                  <Cell onClick={(e) => e.stopPropagation()}>
                    {links?.ticket ? (
                      <a href={getJiraTicketUrl(links.ticket)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-data text-ink underline-offset-2 hover:underline">
                        {links.ticket.match(/[A-Z]+-\d+/)?.[0] ?? 'Ticket'}<ExternalLink aria-hidden="true" className="h-3 w-3 text-muted" />
                      </a>
                    ) : canEdit(drift) && (
                      <button type="button" onClick={() => setPrompt({ kind: 'ticket', drift })} className="cursor-pointer border border-dashed border-rule-strong px-2 py-0.5 text-xs text-muted hover:text-ink">Link ticket</button>
                    )}
                  </Cell>
                  <Cell className="text-right" onClick={(e) => e.stopPropagation()}>
                    {canEdit(drift) && !RESOLVED.includes(a.status) && (
                      <button type="button" disabled={update.isPending} onClick={() => setPrompt({ kind: 'done', drift })} className="btn-secondary h-control-sm text-xs"><Check aria-hidden="true" className="h-3.5 w-3.5" />Fixed</button>
                    )}
                  </Cell>
                </Row>
              )
            })}
          </DataTable>
        )}
      </Panel>

      {prompt?.kind === 'done' && <NameDialog title="Mark as fixed" description={`${prompt.drift.title} · ${prompt.drift.attributes.service}`} action="Mark as fixed" onConfirm={confirm} onClose={() => setPrompt(null)} />}
      {prompt?.kind === 'ticket' && <NameDialog title="Link a ticket" description={prompt.drift.title} action="Link ticket" type="url" label="Ticket URL" placeholder={getJiraTicketUrl('DRIFT-123')} onConfirm={confirm} onClose={() => setPrompt(null)} />}
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </PageBody>
  )
}
