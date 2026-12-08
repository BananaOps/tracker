import { useCallback, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { ListState } from '../../components/admin/adminUi'
import { ApiKeyCreateDialog } from '../../components/admin/ApiKeyCreateDialog'
import ConfirmDialog from '../../components/ui/confirm-dialog'
import { Stamp } from '../../components/event/Stamps'
import { Cell, DataTable, Row } from '../../components/ui/data-table'
import { PageBody, Panel } from '../../components/ui/panel'
import Toast from '../../components/Toast'
import { useAuth } from '../../contexts/auth'
import { formatDate, QUERY_KEYS } from '../../lib/admin'
import { authApi, getApiErrorMessage } from '../../lib/authApi'
import type { ApiKey, CreateApiKeyInput, CreateApiKeyResult } from '../../types/auth'

type KeyStatus = 'active' | 'revoked' | 'expired'

function keyStatus(key: ApiKey, now: number = Date.now()): KeyStatus {
  if (key.revokedAt) return 'revoked'
  if (key.expiresAt && new Date(key.expiresAt).getTime() <= now) return 'expired'
  return 'active'
}

function StatusBadge({ status }: { status: KeyStatus }) {
  if (status === 'revoked') return <Stamp className="border-rule-strong text-muted">Revoked</Stamp>
  if (status === 'expired') return <Stamp className="bg-status-warn-wash text-status-warn">Expired</Stamp>
  return <Stamp className="bg-status-ok-wash text-status-ok">Active</Stamp>
}

export default function ApiKeysPage() {
  const { principal } = useAuth()
  const queryClient = useQueryClient()
  const keysQuery = useQuery({ queryKey: QUERY_KEYS.apiKeys, queryFn: authApi.listApiKeys })
  const teamsQuery = useQuery({ queryKey: QUERY_KEYS.teams, queryFn: authApi.listTeams })
  const usersQuery = useQuery({ queryKey: QUERY_KEYS.users, queryFn: authApi.listUsers })
  const userName = (id: string) => usersQuery.data?.find((u) => u.id === id)?.username ?? id

  const [dialogOpen, setDialogOpen] = useState(false)
  const [result, setResult] = useState<CreateApiKeyResult | null>(null)
  const [revoking, setRevoking] = useState<ApiKey | null>(null)
  const [toast, setToast] = useState<{ message: string; tone?: 'error' } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const teamName = useMemo(() => {
    const map = new Map<string, string>()
    for (const t of teamsQuery.data ?? []) map.set(t.id, t.name)
    return (id: string) => map.get(id) ?? id
  }, [teamsQuery.data])

  const createMutation = useMutation({
    mutationFn: (input: CreateApiKeyInput) => authApi.createApiKey(input),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.apiKeys })
      setError(null)
      setResult(created)
    },
    onError: (err) => setError(getApiErrorMessage(err, 'Could not create the API key')),
  })

  const closeDialog = useCallback(() => {
    setDialogOpen(false)
    setResult(null)
    setError(null)
    createMutation.reset()
  }, [createMutation])

  const revokeMutation = useMutation({
    mutationFn: (id: string) => authApi.revokeApiKey(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.apiKeys })
      setRevoking(null)
      setToast({ message: 'API key revoked' })
    },
    onError: (err) => {
      setRevoking(null)
      setToast({ message: getApiErrorMessage(err, 'Could not revoke the API key'), tone: 'error' })
    },
  })

  const keys = keysQuery.data ?? []

  return (
    <PageBody>
      <p className="text-small text-muted">Keys for automation, sent in the X-Api-Key header. A key carries the permissions of its team; a global key acts as an administrator.</p>
      <Panel title="API keys" aside={<button type="button" className="btn-primary ml-auto" onClick={() => setDialogOpen(true)}><Plus aria-hidden="true" className="h-4 w-4" />New API key</button>}>
        {keys.length === 0 ? (
          <ListState query={keysQuery} empty="No API key yet" error="API keys could not be loaded" />
        ) : (
          <DataTable columns={['Prefix', 'Name', 'Team', 'Created by', 'Created', 'Last used', 'Expires', 'Status', '']}>
            {keys.map((k) => {
              const status = keyStatus(k)
              return (
                <Row key={k.id}>
                  <Cell className="text-data">{k.prefix}</Cell>
                  <Cell className="font-semibold">{k.name}</Cell>
                  <Cell>{k.teamId ? teamName(k.teamId) : <Stamp>Global</Stamp>}</Cell>
                  <Cell className="text-ink-2">{userName(k.createdBy) || '—'}</Cell>
                  <Cell className="text-data text-ink-2">{formatDate(k.createdAt)}</Cell>
                  <Cell className="text-data text-ink-2">{formatDate(k.lastUsedAt)}</Cell>
                  <Cell className="text-data text-ink-2">{formatDate(k.expiresAt)}</Cell>
                  <Cell><StatusBadge status={status} /></Cell>
                  <Cell className="text-right">{status !== 'revoked' && <button type="button" aria-label={`Revoke ${k.name}`} className="btn-secondary h-control-sm text-xs" onClick={() => setRevoking(k)}>Revoke</button>}</Cell>
                </Row>
              )
            })}
          </DataTable>
        )}
      </Panel>

      {dialogOpen && (
        <ApiKeyCreateDialog
          teams={teamsQuery.data ?? []}
          canCreateGlobal={principal.isAdmin}
          pending={createMutation.isPending}
          error={error}
          result={result}
          onSubmit={(input) => createMutation.mutate(input)}
          onClose={closeDialog}
        />
      )}
      {revoking && (
        <ConfirmDialog title="Revoke API key" action="Revoke key" onConfirm={() => revokeMutation.mutate(revoking.id)} onClose={() => setRevoking(null)}>
          {`Revoke key ${revoking.prefix} (${revoking.name})? Calls using it will be rejected immediately.`}
        </ConfirmDialog>
      )}
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </PageBody>
  )
}
