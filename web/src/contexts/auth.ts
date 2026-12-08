import { createContext, useContext } from 'react'
import type { AuthConfig, Permission, Principal } from '../types/auth'

export interface AuthContextValue {
  status: 'loading' | 'ready'
  principal: Principal
  config: AuthConfig
  hasPermission: (perm: Permission) => boolean
  inScope: (service: string) => boolean
  logout: () => Promise<void>
  /** Asks the server who is signed in, after a login or a password change. */
  reload: () => Promise<Principal>
  /** Shows an error. */
  showToast: (message: string) => void
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}

/** Whether the caller holds `perm` on a service. */
export function useCan(perm: Permission, service?: string): boolean {
  const { hasPermission, inScope } = useAuth()
  return hasPermission(perm) && (service === undefined || inScope(service))
}

/** The signed-in user, to fill in who owns or locks something. */
export function useMyName(): string {
  const { principal } = useAuth()
  return principal.kind === 'user' ? principal.username : ''
}
