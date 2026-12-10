import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { Lock as LockIcon, Unlock } from 'lucide-react'
import NameDialog from '../components/event/NameDialog'
import { EnvStamp } from '../components/event/Stamps'
import Toast from '../components/Toast'
import { Cell, DataTable, Row } from '../components/ui/data-table'
import { EmptyState, Loading, MetricTile, PageBody, Panel } from '../components/ui/panel'
import { useAuth } from '../contexts/auth'
import { useNow } from '../hooks/useNow'
import { locksApi, type Lock } from '../lib/api'
import { parseTimestamp } from '../lib/dates'
import { apiErrorMessage } from '../lib/errors'
import { formatDuration } from '../lib/events'
import { getEnvironmentLabel } from '../lib/eventUtils'

export default function Locks() {
  const queryClient = useQueryClient()
  const now = useNow()
  const { hasPermission, inScope } = useAuth()
  const [selected, setSelected] = useState<Lock | null>(null)
  const [toast, setToast] = useState<{ message: string; tone?: 'error' } | null>(null)

  const { data, isLoading, isError } = useQuery({ queryKey: ['locks'], queryFn: () => locksApi.list(), refetchInterval: 30_000 })
  const locks = data?.locks ?? []

  const unlock = useMutation({
    mutationFn: (lock: Lock) => locksApi.unlock(lock.id),
    onSuccess: (_, lock) => setToast({ message: `${lock.service} is unlocked` }),
    onError: (err) => setToast({ message: apiErrorMessage(err, 'The service could not be unlocked'), tone: 'error' }),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['locks'] })
      queryClient.invalidateQueries({ queryKey: ['event-locks'] })
    },
  })

  if (isLoading) return <Loading label="Loading locks" />

  return (
    <PageBody>
      <div className="grid gap-3 sm:grid-cols-3">
        <MetricTile label="Active locks" value={locks.length} sub={locks.length ? 'Changes are blocked' : 'Nothing is blocked'} />
        <MetricTile label="Services" value={new Set(locks.map((lock) => lock.service)).size} sub="Locked" />
        <MetricTile label="Environments" value={new Set(locks.map((lock) => lock.environment)).size} sub="With a lock" />
      </div>

      <Panel>
        {locks.length === 0 ? (
          <EmptyState title={isError ? 'Locks could not be loaded' : 'No active lock'}>{isError ? 'Check that the Tracker API is reachable.' : 'Every service is open to changes.'}</EmptyState>
        ) : (
          <DataTable columns={['Service', 'Environment', 'Resource', 'Locked by', 'Since', 'Ends', '']}>
            {locks.map((lock) => {
              const since = parseTimestamp(lock.createdAt || lock.created_at)
              const eventId = lock.eventId || lock.event_id
              const ends = parseTimestamp(lock.expiresAt || lock.expires_at)
              return (
                <Row key={lock.id}>
                  <Cell><span className="flex items-center gap-2 font-semibold"><LockIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-status-warn" />{lock.service}</span></Cell>
                  <Cell><EnvStamp env={lock.environment} quiet /></Cell>
                  <Cell className="text-ink-2">{lock.resource || '—'}</Cell>
                  <Cell>{lock.who}</Cell>
                  <Cell className="text-data text-ink-2">{since ? `${format(since, 'd MMM HH:mm')} · ${formatDuration(now.getTime() - since.getTime())}` : '—'}</Cell>
                  <Cell className="text-data text-ink-2">{ends ? `in ${formatDuration(Math.max(0, ends.getTime() - now.getTime()))}` : eventId ? 'With its event' : 'When unlocked'}</Cell>
                  <Cell>
                    <span className="flex justify-end gap-1.5">
                      {eventId && <Link to={`/events/${eventId}`} className="btn-ghost h-control-sm text-xs">View event</Link>}
                      {hasPermission('lock:write') && inScope(lock.service) && <button type="button" disabled={unlock.isPending} onClick={() => setSelected(lock)} className="btn-secondary h-control-sm text-xs"><Unlock aria-hidden="true" className="h-3.5 w-3.5" />Unlock</button>}
                    </span>
                  </Cell>
                </Row>
              )
            })}
          </DataTable>
        )}
      </Panel>

      {selected && (
        <NameDialog
          title="Unlock service"
          description={`${selected.service} · ${getEnvironmentLabel(selected.environment) ?? 'no environment'}, locked by ${selected.who}`}
          action="Unlock"
          onConfirm={() => { unlock.mutate(selected); setSelected(null) }}
          onClose={() => setSelected(null)}
        />
      )}
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </PageBody>
  )
}
