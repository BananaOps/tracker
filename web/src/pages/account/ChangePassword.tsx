import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { FieldRow, FormError } from '../../components/admin/adminUi'
import AuthCard from '../../components/auth/AuthCard'
import { useAuth } from '../../contexts/auth'
import { authApi, getApiErrorMessage, getApiErrorStatus } from '../../lib/authApi'
import { safeRedirect } from '../../lib/authEvents'
import { MIN_PASSWORD_LENGTH } from '../../types/auth'


function messageFor(err: unknown): string {
  switch (getApiErrorStatus(err)) {
    case 401:
      return 'Current password is incorrect'
    case 400:
      return getApiErrorMessage(err, 'The new password was rejected')
    default:
      return getApiErrorMessage(err, 'Could not change the password')
  }
}

export default function ChangePassword() {
  const { principal, reload } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const target = safeRedirect(params.get('redirect'))

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const isLocal = principal.source === 'local'

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`The new password must be at least ${MIN_PASSWORD_LENGTH} characters long`)
      return
    }
    if (newPassword !== confirm) {
      setError('The new password and its confirmation do not match')
      return
    }
    if (newPassword === currentPassword) {
      setError('The new password must differ from the current one')
      return
    }
    setPending(true)
    try {
      await authApi.changePassword(currentPassword, newPassword)
      await reload()
      navigate(target, { replace: true })
    } catch (err) {
      setError(messageFor(err))
      setCurrentPassword('')
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthCard title="Change password" subtitle={<>Signed in as <span className="font-semibold text-ink">{principal.username}</span></>}>
      {!isLocal ? (
        <p className="text-body text-ink-2">Your password is managed by your identity provider. Change it there.</p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {principal.mustChangePassword && <p className="border border-current bg-status-warn-wash px-3 py-2 text-small text-status-warn">You must choose a new password before continuing.</p>}
          <FieldRow id="pw-current" label="Current password">
            <input id="pw-current" type="password" className="input" autoComplete="current-password" autoFocus required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </FieldRow>
          <FieldRow id="pw-new" label="New password" hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}>
            <input id="pw-new" type="password" className="input" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </FieldRow>
          <FieldRow id="pw-confirm" label="Confirm new password">
            <input id="pw-confirm" type="password" className="input" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </FieldRow>
          <FormError message={error} />
          <button type="submit" className="btn-primary w-full" disabled={pending || !currentPassword || !newPassword || !confirm}>Change password</button>
        </form>
      )}
      {!principal.mustChangePassword && <Link to={target} className="btn-ghost w-full">Back</Link>}
    </AuthCard>
  )
}
