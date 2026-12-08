import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/auth'
import { loginPathFor } from '../../lib/authEvents'
import type { Permission } from '../../types/auth'
import AccessDenied from './AccessDenied'

interface RequirePermissionProps {
  /** Permission the route needs. Omit to only require a signed-in user. */
  perm?: Permission
  children: ReactNode
}

/**
 * Route guard. Visitors lacking access are sent to /login with a redirect back
 * here; signed-in users lacking access see AccessDenied.
 */
export function RequirePermission({ perm, children }: RequirePermissionProps) {
  const { principal, hasPermission } = useAuth()
  const location = useLocation()
  if (perm ? hasPermission(perm) : principal.kind === 'user') return <>{children}</>
  if (!principal.authenticated) return <Navigate to={loginPathFor(location)} replace />
  return <AccessDenied />
}

/** The server refuses everything until a temporary password is changed. */
export function RequirePasswordChanged({ children }: { children: ReactNode }) {
  const { principal } = useAuth()
  const location = useLocation()
  if (!principal.mustChangePassword) return <>{children}</>
  if (location.pathname === '/account/password') return null
  return <Navigate to={`/account/password?redirect=${encodeURIComponent(location.pathname + location.search)}`} replace />
}
