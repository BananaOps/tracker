import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../../test/renderWithProviders'
import TeamsPage from './TeamsPage'
import { QUERY_KEYS } from '../../lib/admin'
import type { Team, User } from '../../types/auth'

const teams: Team[] = [
  { id: 't-admin', name: 'Administrators', description: 'Built-in', permissions: ['access:manage'], scopeAll: true, scopeServices: [], oidcGroups: [], builtin: true },
  // 'legacy:custom' is not in the frontend's Permission union: it stands in
  // for a permission the backend knows about that this build does not yet.
  { id: 't-plat', name: 'Platform', description: 'Platform team', permissions: ['event:read', 'event:write', 'legacy:custom'], scopeAll: true, scopeServices: [], oidcGroups: ['platform-eng'], builtin: false },
  // A team restricted through the API: the dialog has no scope editor yet.
  { id: 't-pay', name: 'Payments', description: 'Payments team', permissions: ['event:read'], scopeAll: false, scopeServices: ['payments-api', 'ledger'], oidcGroups: [], builtin: false },
]
const users: User[] = [
  { id: 'u-admin', username: 'admin', email: '', displayName: 'admin', source: 'local', teamIds: ['t-admin'], disabled: false, mustChangePassword: false },
  { id: 'u-bob', username: 'bob', email: '', displayName: 'Bob', source: 'oidc', teamIds: ['t-plat'], disabled: false, mustChangePassword: false },
]

vi.mock('../../lib/authApi', () => ({
  authApi: { listTeams: vi.fn(), listUsers: vi.fn(), createTeam: vi.fn(), updateTeam: vi.fn(), deleteTeam: vi.fn() },
  getApiErrorStatus: () => undefined,
  getApiErrorMessage: (err: unknown, fallback: string) => (err as { message?: string } | null)?.message || fallback,
}))

import { authApi } from '../../lib/authApi'

const mocked = authApi as unknown as Record<'listTeams' | 'listUsers' | 'createTeam' | 'updateTeam' | 'deleteTeam', ReturnType<typeof vi.fn>>

beforeEach(() => {
  mocked.listTeams.mockReset().mockResolvedValue(teams)
  mocked.listUsers.mockReset().mockResolvedValue(users)
  mocked.createTeam.mockReset()
  mocked.updateTeam.mockReset()
  mocked.deleteTeam.mockReset()
})

describe('TeamsPage', () => {
  it('lists teams with members count and hides delete for builtin teams', async () => {
    renderWithProviders(<TeamsPage />, { route: '/admin/teams' })
    const adminRow = (await screen.findByText('Administrators')).closest('tr') as HTMLElement
    expect(within(adminRow).getAllByText('Built-in')).toHaveLength(2)
    expect(within(adminRow).queryByRole('button', { name: /^Delete / })).not.toBeInTheDocument()
    const platRow = screen.getByText('Platform').closest('tr') as HTMLElement
    expect(within(platRow).getByText('platform-eng')).toBeInTheDocument()
    expect(within(platRow).getByText('1')).toBeInTheDocument()
    expect(within(platRow).getByRole('button', { name: /^Delete / })).toBeInTheDocument()
  })

  it('creates a team with permissions and OIDC groups', async () => {
    mocked.createTeam.mockResolvedValue(teams[1])
    renderWithProviders(<TeamsPage />, { route: '/admin/teams' })
    await screen.findByText('Platform')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'New team' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Name'), 'Payments')
    await user.type(within(dialog).getByLabelText('Description'), 'Payments squad')
    await user.click(within(dialog).getByLabelText('event:read'))
    await user.click(within(dialog).getByLabelText('lock:write'))
    await user.type(within(dialog).getByLabelText('OIDC groups'), 'payments-team{Enter}')
    await user.click(within(dialog).getByRole('button', { name: 'Create team' }))
    await waitFor(() =>
      expect(mocked.createTeam).toHaveBeenCalledWith({
        name: 'Payments',
        description: 'Payments squad',
        permissions: ['event:read', 'lock:write'],
        scopeAll: true,
        scopeServices: [],
        oidcGroups: ['payments-team'],
      }),
    )
    expect(await screen.findByRole('status')).toHaveTextContent('Team created')
  })

  it('locks name and permissions for a builtin team but allows OIDC groups', async () => {
    mocked.updateTeam.mockResolvedValue(teams[0])
    renderWithProviders(<TeamsPage />, { route: '/admin/teams' })
    const adminRow = (await screen.findByText('Administrators')).closest('tr') as HTMLElement
    const user = userEvent.setup()
    await user.click(within(adminRow).getByRole('button', { name: /^Edit / }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('Name')).toBeDisabled()
    expect(within(dialog).getByLabelText('access:manage')).toBeDisabled()
    expect(within(dialog).getByText(/Members: admin\./)).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText('OIDC groups'), 'tracker-admins{Enter}')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(mocked.updateTeam).toHaveBeenCalledWith('t-admin', {
        name: 'Administrators',
        description: 'Built-in',
        permissions: ['access:manage'],
        scopeAll: true,
        scopeServices: [],
        oidcGroups: ['tracker-admins'],
      }),
    )
  })

  it('deletes a team after confirmation and refreshes users and API keys too', async () => {
    mocked.deleteTeam.mockResolvedValue(undefined)
    const { queryClient } = renderWithProviders(<TeamsPage />, { route: '/admin/teams' })
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    const platRow = (await screen.findByText('Platform')).closest('tr') as HTMLElement
    const user = userEvent.setup()
    await user.click(within(platRow).getByRole('button', { name: /^Delete / }))
    expect(screen.getByText(/Delete team Platform\?/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete team' }))
    await waitFor(() => expect(mocked.deleteTeam).toHaveBeenCalledWith('t-plat'))
    expect(await screen.findByRole('status')).toHaveTextContent('Team deleted')
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: QUERY_KEYS.users })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: QUERY_KEYS.apiKeys })
  })

  it('preserves a permission unknown to this build when toggling another one', async () => {
    mocked.updateTeam.mockResolvedValue(teams[1])
    const { queryClient } = renderWithProviders(<TeamsPage />, { route: '/admin/teams' })
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    const platRow = (await screen.findByText('Platform')).closest('tr') as HTMLElement
    const user = userEvent.setup()
    await user.click(within(platRow).getByRole('button', { name: /^Edit / }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByLabelText('catalog:read'))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(mocked.updateTeam).toHaveBeenCalledWith('t-plat', {
        name: 'Platform',
        description: 'Platform team',
        permissions: ['event:read', 'event:write', 'catalog:read', 'legacy:custom'],
        scopeAll: true,
        scopeServices: [],
        oidcGroups: ['platform-eng'],
      }),
    )
    expect(await screen.findByRole('status')).toHaveTextContent('Team updated')
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: QUERY_KEYS.users })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: QUERY_KEYS.apiKeys })
  })

  it('keeps the scope of a restricted team when editing it', async () => {
    mocked.updateTeam.mockResolvedValue(teams[2])
    renderWithProviders(<TeamsPage />, { route: '/admin/teams' })
    const payRow = (await screen.findByText('Payments')).closest('tr') as HTMLElement
    const user = userEvent.setup()
    await user.click(within(payRow).getByRole('button', { name: /^Edit / }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('payments-api')).toBeInTheDocument()
    await user.click(within(dialog).getByLabelText('event:write'))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(mocked.updateTeam).toHaveBeenCalledWith('t-pay', {
        name: 'Payments',
        description: 'Payments team',
        permissions: ['event:read', 'event:write'],
        scopeAll: false,
        scopeServices: ['payments-api', 'ledger'],
        oidcGroups: [],
      }),
    )
  })

  it('restricts a team to some services, and refuses an empty list', async () => {
    const update = vi.spyOn(authApi, 'updateTeam')
    renderWithProviders(<TeamsPage />, { route: '/admin/teams' })
    const user = userEvent.setup()
    const platRow = (await screen.findByText('Platform')).closest('tr') as HTMLElement
    await user.click(within(platRow).getByRole('button', { name: /^Edit / }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Only some' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Add at least one service')
    await user.type(within(dialog).getByLabelText('Service names'), 'checkout{Enter}')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(update).toHaveBeenCalledWith('t-plat', expect.objectContaining({ scopeAll: false, scopeServices: ['checkout'] })))
  })
})
