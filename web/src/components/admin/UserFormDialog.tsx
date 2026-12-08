import { useState, type FormEvent } from 'react'
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog'
import { CheckRow, FieldRow, FormError } from './adminUi'
import { MIN_PASSWORD_LENGTH } from '../../types/auth'
import type { CreateUserInput, Team, UpdateUserInput, User } from '../../types/auth'

interface UserFormDialogProps {
  /** undefined = create mode. */
  user?: User
  teams: Team[]
  /** Id of the signed-in user: their own account cannot be disabled here. */
  currentUserId: string
  pending: boolean
  error: string | null
  onCreate: (input: CreateUserInput) => void
  onUpdate: (id: string, input: UpdateUserInput) => void
  onClose: () => void
}

export function UserFormDialog({ user, teams, currentUserId, pending, error, onCreate, onUpdate, onClose }: UserFormDialogProps) {
  const isEdit = user !== undefined
  const isLocal = !isEdit || user.source === 'local'
  const isSelf = isEdit && user.id === currentUserId

  const [username, setUsername] = useState(user?.username ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [displayName, setDisplayName] = useState(user?.displayName ?? '')
  const [password, setPassword] = useState('')
  const [teamIds, setTeamIds] = useState(user?.teamIds ?? [])
  const [disabled, setDisabled] = useState(user?.disabled ?? false)
  const [localError, setLocalError] = useState<string | null>(null)

  const toggleTeam = (id: string, checked: boolean) => {
    setTeamIds((ids) => (checked ? (ids.includes(id) ? ids : [...ids, id]) : ids.filter((x) => x !== id)))
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setLocalError(null)
    if (password && password.length < MIN_PASSWORD_LENGTH) {
      setLocalError(`The password must be at least ${MIN_PASSWORD_LENGTH} characters long`)
      return
    }
    if (isEdit) {
      const input: UpdateUserInput = { email, displayName, teamIds, disabled }
      if (isLocal && password) input.newPassword = password
      onUpdate(user.id, input)
      return
    }
    if (!username.trim() || !password) {
      setLocalError('Username and temporary password are required')
      return
    }
    onCreate({ username: username.trim(), email: email.trim(), displayName: displayName.trim(), password, teamIds })
  }

  const title = isEdit ? `Edit ${user.username}` : 'New user'

  return (
    <Dialog open onClose={onClose} label={title}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogClose onClick={onClose} />
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto p-5" noValidate>
          {isEdit ? (
            <FieldRow id="user-username" label="Username">
              <input className="input" id="user-username" value={username} disabled readOnly />
            </FieldRow>
          ) : (
            <FieldRow id="user-username" label="Username">
              <input className="input" id="user-username" value={username} autoComplete="off" required onChange={(e) => setUsername(e.target.value)} />
            </FieldRow>
          )}
          <FieldRow id="user-email" label="Email" hint={isLocal ? undefined : 'Managed by the identity provider'}>
            <input className="input" id="user-email" type="email" value={email} disabled={!isLocal} onChange={(e) => setEmail(e.target.value)} />
          </FieldRow>
          <FieldRow id="user-display-name" label="Display name" hint={isLocal ? undefined : 'Managed by the identity provider'}>
            <input className="input" id="user-display-name" value={displayName} disabled={!isLocal} onChange={(e) => setDisplayName(e.target.value)} />
          </FieldRow>
          {isLocal && (
            <FieldRow
              id="user-password"
              label={isEdit ? 'Reset password' : 'Temporary password'}
              hint={isEdit ? `Leave empty to keep the current password. At least ${MIN_PASSWORD_LENGTH} characters.` : `At least ${MIN_PASSWORD_LENGTH} characters. The user must change it at first sign-in.`}
            >
              <input className="input" id="user-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </FieldRow>
          )}
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-label text-muted">Teams</legend>
            {teams.length === 0 && <p className="text-caption text-muted">No team yet.</p>}
            {teams.map((t) => <CheckRow key={t.id} id={`user-team-${t.id}`} label={t.name} checked={teamIds.includes(t.id)} onChange={(c) => toggleTeam(t.id, c)} />)}
          </fieldset>
          {isEdit && <CheckRow id="user-disabled" label="Account disabled" hint={isSelf ? 'You cannot disable your own account.' : undefined} checked={disabled} disabled={isSelf} onChange={setDisabled} />}
          <FormError message={localError ?? error} />
          <div className="flex gap-2">
            <button type="submit" className="btn-primary" disabled={pending}>{isEdit ? 'Save' : 'Create user'}</button>
            <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
