import { useCallback, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { ListState } from '../../components/admin/adminUi'
import ConfirmDialog from '../../components/ui/confirm-dialog'
import { TeamFormDialog } from '../../components/admin/TeamFormDialog'
import { Stamp } from '../../components/event/Stamps'
import { Cell, DataTable, Row } from '../../components/ui/data-table'
import { PageBody, Panel } from '../../components/ui/panel'
import Toast from '../../components/Toast'
import { QUERY_KEYS } from '../../lib/admin'
import { authApi, getApiErrorMessage } from '../../lib/authApi'
import type { Team, TeamInput } from '../../types/auth'

export default function TeamsPage() {
  const queryClient = useQueryClient()
  const teamsQuery = useQuery({ queryKey: QUERY_KEYS.teams, queryFn: authApi.listTeams })
  const usersQuery = useQuery({ queryKey: QUERY_KEYS.users, queryFn: authApi.listUsers })

  const [dialog, setDialog] = useState<{ open: boolean; team?: Team }>({ open: false })
  const [deleting, setDeleting] = useState<Team | null>(null)
  const [toast, setToast] = useState<{ message: string; tone?: 'error' } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const membersOf = useMemo(() => {
    const users = usersQuery.data ?? []
    return (teamId: string) => users.filter((u) => u.teamIds.includes(teamId))
  }, [usersQuery.data])

  const closeDialog = useCallback(() => {
    setDialog({ open: false })
    setError(null)
  }, [])

  // A team rename or removal can also invalidate what users/apiKeys have
  // cached (team names shown inline, ids that stop resolving), so those two
  // callers pass their query keys along; a fresh team never appears there.
  const onSuccess = (message: string, alsoInvalidate: (readonly unknown[])[] = []) => {
    void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.teams })
    for (const queryKey of alsoInvalidate) void queryClient.invalidateQueries({ queryKey })
    closeDialog()
    setDeleting(null)
    setToast({ message })
  }

  const createMutation = useMutation({
    mutationFn: (input: TeamInput) => authApi.createTeam(input),
    onSuccess: () => onSuccess('Team created'),
    onError: (err) => setError(getApiErrorMessage(err, 'Could not create the team')),
  })
  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: TeamInput }) => authApi.updateTeam(id, input),
    onSuccess: () => onSuccess('Team updated', [QUERY_KEYS.users, QUERY_KEYS.apiKeys]),
    onError: (err) => setError(getApiErrorMessage(err, 'Could not update the team')),
  })
  const deleteMutation = useMutation({
    mutationFn: (id: string) => authApi.deleteTeam(id),
    onSuccess: () => onSuccess('Team deleted', [QUERY_KEYS.users, QUERY_KEYS.apiKeys]),
    onError: (err) => {
      setDeleting(null)
      setToast({ message: getApiErrorMessage(err, 'Could not delete the team'), tone: 'error' })
    },
  })

  const pending = createMutation.isPending || updateMutation.isPending
  const teams = teamsQuery.data ?? []

  const submit = (input: TeamInput) => {
    if (dialog.team) updateMutation.mutate({ id: dialog.team.id, input })
    else createMutation.mutate(input)
  }

  return (
    <PageBody>
      <p className="text-small text-muted">A team grants its permissions to its members and to its API keys.</p>
      <Panel title="Teams" aside={<button type="button" className="btn-primary ml-auto" onClick={() => setDialog({ open: true })}><Plus aria-hidden="true" className="h-4 w-4" />New team</button>}>
        {teams.length === 0 ? (
          <ListState query={teamsQuery} empty="No team yet" error="Teams could not be loaded" />
        ) : (
          <DataTable columns={['Name', 'Description', 'Permissions', 'Scope', 'OIDC groups', 'Members', '']}>
            {teams.map((t) => (
              <Row key={t.id}>
                <Cell className="font-semibold"><span className="flex items-center gap-2">{t.name}{t.builtin && <Stamp className="border-rule-strong text-ink-2">Built-in</Stamp>}</span></Cell>
                <Cell className="whitespace-normal text-ink-2">{t.description || '—'}</Cell>
                <Cell title={t.permissions.join(', ')}>{t.permissions.length} permission{t.permissions.length === 1 ? '' : 's'}</Cell>
                <Cell title={t.scopeServices.join(', ')} className="text-ink-2">{t.scopeAll ? 'All services' : `${t.scopeServices.length} service${t.scopeServices.length === 1 ? '' : 's'}`}</Cell>
                <Cell className="whitespace-normal text-data text-ink-2">{t.oidcGroups.join(', ') || '—'}</Cell>
                <Cell>{membersOf(t.id).length}</Cell>
                <Cell>
                  <span className="flex justify-end gap-1.5">
                    <button type="button" aria-label={`Edit ${t.name}`} className="btn-secondary h-control-sm text-xs" onClick={() => setDialog({ open: true, team: t })}>Edit</button>
                    {!t.builtin && <button type="button" aria-label={`Delete ${t.name}`} className="btn-ghost h-control-sm text-xs" onClick={() => setDeleting(t)}>Delete</button>}
                  </span>
                </Cell>
              </Row>
            ))}
          </DataTable>
        )}
      </Panel>

      {dialog.open && (
        <TeamFormDialog team={dialog.team} members={dialog.team ? membersOf(dialog.team.id) : []} pending={pending} error={error} onSubmit={submit} onClose={closeDialog} />
      )}
      {deleting && (
        <ConfirmDialog title="Delete team" action="Delete team" onConfirm={() => deleteMutation.mutate(deleting.id)} onClose={() => setDeleting(null)}>
          {`Delete team ${deleting.name}? Members lose its permissions and its API keys stop working.`}
        </ConfirmDialog>
      )}
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </PageBody>
  )
}
