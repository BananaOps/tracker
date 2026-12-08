import { useCallback, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { ListState } from '../../components/admin/adminUi'
import { UserFormDialog } from '../../components/admin/UserFormDialog'
import { Stamp } from '../../components/event/Stamps'
import { Cell, DataTable, Row } from '../../components/ui/data-table'
import { PageBody, Panel } from '../../components/ui/panel'
import Toast from '../../components/Toast'
import { useAuth } from '../../contexts/auth'
import { QUERY_KEYS } from '../../lib/admin'
import { authApi, getApiErrorMessage } from '../../lib/authApi'
import type { CreateUserInput, UpdateUserInput, User } from '../../types/auth'

export default function UsersPage() {
  const { principal } = useAuth()
  const queryClient = useQueryClient()
  const usersQuery = useQuery({ queryKey: QUERY_KEYS.users, queryFn: authApi.listUsers })
  const teamsQuery = useQuery({ queryKey: QUERY_KEYS.teams, queryFn: authApi.listTeams })

  const [dialog, setDialog] = useState<{ open: boolean; user?: User }>({ open: false })
  const [toast, setToast] = useState<{ message: string; tone?: 'error' } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const teamName = useMemo(() => {
    const map = new Map<string, string>()
    for (const t of teamsQuery.data ?? []) map.set(t.id, t.name)
    return (id: string) => map.get(id) ?? id
  }, [teamsQuery.data])

  const closeDialog = useCallback(() => {
    setDialog({ open: false })
    setError(null)
  }, [])

  const onSuccess = (message: string) => {
    void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.users })
    closeDialog()
    setToast({ message })
  }

  const createMutation = useMutation({
    mutationFn: (input: CreateUserInput) => authApi.createUser(input),
    onSuccess: () => onSuccess('User created'),
    onError: (err) => setError(getApiErrorMessage(err, 'Could not create the user')),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateUserInput }) => authApi.updateUser(id, input),
    onSuccess: () => onSuccess('User updated'),
    onError: (err) => setError(getApiErrorMessage(err, 'Could not update the user')),
  })

  const pending = createMutation.isPending || updateMutation.isPending
  const users = usersQuery.data ?? []

  return (
    <PageBody>
      <Panel title="Accounts" aside={<button type="button" className="btn-primary ml-auto" onClick={() => setDialog({ open: true })}><Plus aria-hidden="true" className="h-4 w-4" />New user</button>}>
        {users.length === 0 ? (
          <ListState query={usersQuery} empty="No user yet" error="Users could not be loaded" />
        ) : (
          <DataTable columns={['Username', 'Display name', 'Email', 'Source', 'Teams', 'Status', '']}>
            {users.map((u) => (
              <Row key={u.id}>
                <Cell className="font-semibold">{u.username}{u.id === principal.userId && <span className="font-normal text-muted"> (you)</span>}</Cell>
                <Cell>{u.displayName || '—'}</Cell>
                <Cell className="text-ink-2">{u.email || '—'}</Cell>
                <Cell className="text-data text-ink-2">{u.source}</Cell>
                <Cell className="whitespace-normal text-ink-2">{u.teamIds.length ? u.teamIds.map(teamName).join(', ') : '—'}</Cell>
                <Cell>
                  <span className="flex gap-1.5">
                    {u.disabled ? <Stamp className="bg-status-fail-wash text-status-fail">Disabled</Stamp> : <Stamp className="bg-status-ok-wash text-status-ok">Active</Stamp>}
                    {u.mustChangePassword && <Stamp className="bg-status-warn-wash text-status-warn">Password change required</Stamp>}
                  </span>
                </Cell>
                <Cell className="text-right"><button type="button" aria-label={`Edit ${u.username}`} className="btn-secondary h-control-sm text-xs" onClick={() => setDialog({ open: true, user: u })}>Edit</button></Cell>
              </Row>
            ))}
          </DataTable>
        )}
      </Panel>

      {dialog.open && (
        <UserFormDialog
          user={dialog.user}
          teams={teamsQuery.data ?? []}
          currentUserId={principal.userId}
          pending={pending}
          error={error}
          onCreate={(input) => createMutation.mutate(input)}
          onUpdate={(id, input) => updateMutation.mutate({ id, input })}
          onClose={closeDialog}
        />
      )}
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </PageBody>
  )
}
