import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import Toast from '../components/Toast'
import { Loading } from '../components/ui/panel'
import { authApi, getApiErrorStatus } from '../lib/authApi'
import { AUTH_UNAUTHORIZED_EVENT, loginPathFor, onAuthEvent } from '../lib/authEvents'
import { ANONYMOUS_FALLBACK, DEFAULT_CONFIG, type AuthConfig, type Permission, type Principal } from '../types/auth'
import { AuthContext, type AuthContextValue } from './auth'

const isStaticMode = import.meta.env.VITE_STATIC_MODE === 'true'

/**
 * Resolves the principal after a rejected `/auth/me`: a refused session
 * (401/403) gets no permission at all, never the permissive fallback;
 * anything else (network, 5xx) falls back to an anonymous principal so that
 * the pages show their own "API unreachable" state. The backend enforces.
 */
function principalAfterMeFailure(reason: unknown): Principal {
  const httpStatus = getApiErrorStatus(reason)
  if (httpStatus === 401 || httpStatus === 403) return { ...ANONYMOUS_FALLBACK, permissions: [] }
  console.warn('auth: /auth/me unreachable, using the anonymous principal', reason)
  return ANONYMOUS_FALLBACK
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<'loading' | 'ready'>(isStaticMode ? 'ready' : 'loading')
  const [principal, setPrincipal] = useState<Principal>(ANONYMOUS_FALLBACK)
  // The static demo has no backend to sign in against.
  const [config, setConfig] = useState<AuthConfig>(isStaticMode ? { ...DEFAULT_CONFIG, localLoginEnabled: false } : DEFAULT_CONFIG)
  const [toast, setToast] = useState<string | null>(null)
  // Read by the event listener, which is registered once.
  const latest = useRef({ location, principal })
  useEffect(() => {
    latest.current = { location, principal }
  })
  // Only the last /auth/me answer counts.
  const generation = useRef(0)
  // Set while a sign-out navigation is in flight; see logout().
  const pendingLogout = useRef(false)

  const reload = useCallback(async (): Promise<Principal> => {
    if (isStaticMode) return ANONYMOUS_FALLBACK
    const current = ++generation.current
    const [cfg, me] = await Promise.allSettled([authApi.getConfig(), authApi.me()])
    const resolved = me.status === 'fulfilled' ? me.value : principalAfterMeFailure(me.reason)
    if (current !== generation.current) return resolved
    // What another account loaded must not be shown to this one.
    if (resolved.userId !== latest.current.principal.userId) queryClient.clear()
    if (cfg.status === 'fulfilled') setConfig(cfg.value)
    setPrincipal(resolved)
    setStatus('ready')
    return resolved
  }, [queryClient])

  useEffect(() => {
    void reload()
  }, [reload])

  // A 401 only matters to a signed-in user: their session ended. The route
  // guards already decide what a visitor may open, and a background request
  // they may not make must not throw them out of the page.
  useEffect(() => onAuthEvent(AUTH_UNAUTHORIZED_EVENT, () => {
    if (latest.current.principal.kind !== 'user') return
    void reload().then((me) => {
      const { location: current } = latest.current
      if (me.kind !== 'user' && current.pathname !== '/login') navigate(loginPathFor(current), { replace: true })
    })
  }), [navigate, reload])

  const hasPermission = useCallback((perm: Permission) => principal.permissions.includes(perm), [principal.permissions])

  const inScope = useCallback(
    (service: string) => principal.scopeAll || principal.scopeServices.includes(service),
    [principal.scopeAll, principal.scopeServices],
  )

  const logout = useCallback(async () => {
    // A rejected sign-out propagates: the session is still alive, so neither
    // the principal nor the location change.
    await authApi.logout()
    let me: Principal
    try {
      me = await authApi.me()
    } catch (err) {
      me = principalAfterMeFailure(err)
    }
    generation.current++
    // Route changes are React transitions, so they commit after urgent state
    // updates: a protected page would re-render as a visitor first and its
    // guard would push its own `/login?redirect=...`. Hide the routed tree
    // until the location has reached /login.
    if (latest.current.location.pathname !== '/login') {
      pendingLogout.current = true
      setStatus('loading')
    }
    queryClient.clear()
    setPrincipal(me)
    navigate('/login', { replace: true })
  }, [navigate, queryClient])

  useEffect(() => {
    if (pendingLogout.current && location.pathname === '/login') {
      pendingLogout.current = false
      setStatus('ready')
    }
  }, [location.pathname])

  const showToast = useCallback((message: string) => setToast(message), [])

  const value = useMemo<AuthContextValue>(
    () => ({ status, principal, config, hasPermission, inScope, logout, reload, showToast }),
    [status, principal, config, hasPermission, inScope, logout, reload, showToast],
  )

  return (
    <AuthContext.Provider value={value}>
      {status === 'loading' ? <div className="flex h-screen bg-mission text-ink"><Loading label="Loading session" /></div> : children}
      {toast && <Toast message={toast} tone="error" onClose={() => setToast(null)} />}
    </AuthContext.Provider>
  )
}
