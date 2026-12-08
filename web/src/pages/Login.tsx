import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { KeyRound } from 'lucide-react'
import { FieldRow, FormError } from '../components/admin/adminUi'
import AuthCard from '../components/auth/AuthCard'
import { useAuth } from '../contexts/auth'
import { authApi, getApiErrorMessage, getApiErrorStatus } from '../lib/authApi'
import { safeRedirect } from '../lib/authEvents'

const OIDC_LOGIN_PATH = '/api/v1alpha1/auth/oidc/login'

function messageFor(err: unknown): string {
  switch (getApiErrorStatus(err)) {
    case 401:
      return 'Invalid username or password'
    case 429:
      return 'Too many attempts, wait a minute and try again'
    case 403:
      return 'Sign-in refused: open Tracker from its configured public URL'
    default:
      return getApiErrorMessage(err, 'Sign-in failed')
  }
}

// Codes of a failed single sign-on, see docs/AUTHENTICATION.md.
const SSO_ERRORS: Record<string, string> = {
  oidc_denied: 'Your identity provider refused the sign-in',
  oidc_state: 'The sign-in took too long or was interrupted, try again',
  oidc_failed: 'Single sign-on failed. Ask an administrator to check the server logs',
  oidc_unavailable: 'Your identity provider cannot be reached, try again later',
}

export default function Login() {
  const { principal, config, reload } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const target = safeRedirect(params.get('redirect'))

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(SSO_ERRORS[params.get('error') ?? ''] ?? null)
  const [pending, setPending] = useState(false)

  if (principal.kind === 'user') {
    const to = principal.mustChangePassword ? `/account/password?redirect=${encodeURIComponent(target)}` : target
    return <Navigate to={to} replace />
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setPending(true)
    try {
      await authApi.login(username.trim(), password)
      const me = await reload()
      if (me.mustChangePassword) {
        navigate(`/account/password?redirect=${encodeURIComponent(target)}`, { replace: true })
        return
      }
      navigate(target, { replace: true })
    } catch (err) {
      setError(messageFor(err))
      setPassword('')
    } finally {
      setPending(false)
    }
  }

  const ssoHref = `${OIDC_LOGIN_PATH}?redirect=${encodeURIComponent(target)}`

  return (
    <AuthCard title="Sign in to Tracker" subtitle="Deployments, incidents and locks of your services">
      {!config.localLoginEnabled && <FormError message={error} />}
      {config.oidcEnabled && (
        <a href={ssoHref} className="btn-primary w-full"><KeyRound aria-hidden="true" className="h-4 w-4" />{config.oidcButtonLabel}</a>
      )}
      {config.oidcEnabled && config.localLoginEnabled && (
        <div className="flex items-center gap-3 text-caption text-muted"><span className="h-px flex-1 bg-rule" />or<span className="h-px flex-1 bg-rule" /></div>
      )}
      {config.localLoginEnabled && (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <FieldRow id="login-username" label="Username">
            <input id="login-username" name="username" className="input" autoComplete="username" autoFocus required value={username} onChange={(e) => setUsername(e.target.value)} />
          </FieldRow>
          <FieldRow id="login-password" label="Password">
            <input id="login-password" name="password" type="password" className="input" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </FieldRow>
          <FormError message={error} />
          <button type="submit" className={config.oidcEnabled ? 'btn-secondary w-full' : 'btn-primary w-full'} disabled={pending || !username || !password}>Sign in</button>
        </form>
      )}
      {!config.localLoginEnabled && !config.oidcEnabled && <p className="text-body text-ink-2">No sign-in method is enabled on this instance.</p>}
    </AuthCard>
  )
}
