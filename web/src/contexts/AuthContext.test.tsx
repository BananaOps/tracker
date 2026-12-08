import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../test/renderWithProviders'
import { Route, Routes } from 'react-router-dom'
import { RequirePermission } from '../components/auth/RequirePermission'
import { useAuth } from './auth'
import { AuthProvider } from './AuthContext'
import { emitUnauthorized } from '../lib/authEvents'
import type { AuthConfig, Principal } from '../types/auth'

vi.mock('../lib/authApi', () => ({
  authApi: {
    getConfig: vi.fn(),
    me: vi.fn(),
    logout: vi.fn(),
  },
  getApiErrorStatus: (err: unknown) =>
    err && typeof err === 'object' && 'status' in err ? (err as { status: number }).status : undefined,
}))

import { authApi } from '../lib/authApi'

const mocked = authApi as unknown as {
  getConfig: ReturnType<typeof vi.fn>
  me: ReturnType<typeof vi.fn>
  logout: ReturnType<typeof vi.fn>
}

const config: AuthConfig = {
  localLoginEnabled: true,
  oidcEnabled: false,
  oidcButtonLabel: 'Sign in with SSO',
  anonymousPermissions: [],
  demoMode: false,
}

const alice: Principal = {
  authenticated: true,
  kind: 'user',
  userId: 'u1',
  username: 'alice',
  displayName: 'Alice',
  source: 'local',
  teams: [{ id: 't1', name: 'Platform' }],
  permissions: ['event:read', 'lock:read'],
  scopeAll: false,
  scopeServices: ['payments'],
  mustChangePassword: false,
  isAdmin: false,
}

const loggedOutByServer: Principal = {
  authenticated: false,
  kind: 'anonymous',
  userId: '',
  username: '',
  displayName: '',
  source: '',
  teams: [],
  permissions: ['event:read'],
  scopeAll: false,
  scopeServices: [],
  mustChangePassword: false,
  isAdmin: false,
}

function Probe() {
  const { status, principal, hasPermission, inScope, logout, showToast } = useAuth()
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="user">{principal.username || 'anonymous'}</span>
      <span data-testid="event-read">{String(hasPermission('event:read'))}</span>
      <span data-testid="event-write">{String(hasPermission('event:write'))}</span>
      <span data-testid="access-manage">{String(hasPermission('access:manage'))}</span>
      <span data-testid="scope-payments">{String(inScope('payments'))}</span>
      <span data-testid="scope-billing">{String(inScope('billing'))}</span>
      <button onClick={() => logout().catch(() => showToast('Sign out failed'))}>Sign out</button>
    </div>
  )
}

beforeEach(() => {
  mocked.getConfig.mockResolvedValue(config)
  mocked.me.mockResolvedValue(alice)
  mocked.logout.mockResolvedValue(undefined)
})

describe('AuthProvider', () => {
  it('loads the principal and answers permission and scope questions', async () => {
    renderWithProviders(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
    expect(screen.getByTestId('user')).toHaveTextContent('alice')
    expect(screen.getByTestId('event-read')).toHaveTextContent('true')
    expect(screen.getByTestId('event-write')).toHaveTextContent('false')
    expect(screen.getByTestId('scope-payments')).toHaveTextContent('true')
    expect(screen.getByTestId('scope-billing')).toHaveTextContent('false')
  })

  it('treats scopeAll as every service', async () => {
    mocked.me.mockResolvedValue({ ...alice, scopeAll: true, scopeServices: [] })
    renderWithProviders(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
    expect(screen.getByTestId('scope-billing')).toHaveTextContent('true')
  })

  it('falls back to the anonymous principal when /auth/me is unreachable', async () => {
    mocked.me.mockRejectedValue(new Error('network down'))
    mocked.getConfig.mockRejectedValue(new Error('network down'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    renderWithProviders(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
    expect(screen.getByTestId('user')).toHaveTextContent('anonymous')
    expect(screen.getByTestId('event-write')).toHaveTextContent('true')
    expect(screen.getByTestId('access-manage')).toHaveTextContent('false')
    expect(warn).toHaveBeenCalled()
  })

  it('grants no permission when /auth/me is refused with 401', async () => {
    mocked.me.mockRejectedValue({ status: 401 })
    renderWithProviders(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
    expect(screen.getByTestId('event-read')).toHaveTextContent('false')
    expect(screen.getByTestId('event-write')).toHaveTextContent('false')
    expect(screen.getByTestId('access-manage')).toHaveTextContent('false')
  })

  it('sends a user whose session ended to /login, as a visitor', async () => {
    renderWithProviders(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
      { route: '/locks?env=prod' },
    )
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('alice'))
    mocked.me.mockResolvedValue(loggedOutByServer)
    act(() => emitUnauthorized('/locks/list'))
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/login?redirect=%2Flocks%3Fenv%3Dprod'),
    )
    // Still "alice", the login page would send them straight back.
    expect(screen.getByTestId('user')).toHaveTextContent('anonymous')
  })

  it('leaves a visitor on the page when a background request is refused', async () => {
    mocked.me.mockResolvedValue(loggedOutByServer)
    renderWithProviders(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
      { route: '/dashboard' },
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
    const calls = mocked.me.mock.calls.length
    act(() => emitUnauthorized('/catalogs/list'))
    expect(mocked.me.mock.calls.length).toBe(calls)
    expect(screen.getByTestId('location')).toHaveTextContent('/dashboard')
  })

  it('forgets what another account loaded', async () => {
    const { queryClient } = renderWithProviders(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('alice'))
    queryClient.setQueryData(['events'], 'of alice')
    mocked.me.mockResolvedValue(loggedOutByServer)
    act(() => emitUnauthorized('/event'))
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('anonymous'))
    expect(queryClient.getQueryData(['events'])).toBeUndefined()
  })

  it('does not redirect when already on the login page', async () => {
    renderWithProviders(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
      { route: '/login?redirect=%2Fx' },
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
    act(() => emitUnauthorized('/events/list'))
    expect(screen.getByTestId('location')).toHaveTextContent('/login?redirect=%2Fx')
  })

  it('signs out, adopts the server anonymous principal and lands on plain /login', async () => {
    mocked.me.mockResolvedValueOnce(alice)
    renderWithProviders(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
      { route: '/locks?env=prod' },
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
    expect(screen.getByTestId('user')).toHaveTextContent('alice')
    mocked.me.mockResolvedValueOnce(loggedOutByServer)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }))
    expect(mocked.logout).toHaveBeenCalled()
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/login'))
    expect(screen.getByTestId('location')).not.toHaveTextContent('?')
    // The routed tree is hidden while the sign-out navigation is in flight.
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('anonymous'))
    expect(screen.getByTestId('status')).toHaveTextContent('ready')
  })

  it('signs out from a guarded route without letting the guard add a redirect', async () => {
    mocked.me.mockResolvedValueOnce({ ...alice, permissions: ['access:manage'] })
    renderWithProviders(
      <AuthProvider>
        <Routes>
          <Route
            path="/admin/users"
            element={
              <RequirePermission perm="access:manage">
                <Probe />
              </RequirePermission>
            }
          />
          <Route path="/login" element={<Probe />} />
        </Routes>
      </AuthProvider>,
      { route: '/admin/users' },
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
    mocked.me.mockResolvedValueOnce(loggedOutByServer)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/login'))
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/login$/)
    expect(screen.getByTestId('user')).toHaveTextContent('anonymous')
  })

  it('keeps the session and shows a toast when sign-out fails', async () => {
    mocked.me.mockResolvedValueOnce(alice)
    renderWithProviders(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
      { route: '/dashboard' },
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
    mocked.logout.mockRejectedValueOnce({ status: 500 })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign out failed')
    expect(screen.getByTestId('user')).toHaveTextContent('alice')
    expect(screen.getByTestId('location')).toHaveTextContent('/dashboard')
  })
})
