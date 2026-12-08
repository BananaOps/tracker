import { useState, type FormEvent } from 'react'
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog'
import { Segmented } from '../ui/panel'
import { ChipInput } from './ChipInput'
import { CheckRow, FieldRow, FormError } from './adminUi'
import { ALL_PERMISSIONS, PERMISSION_GROUPS, PERMISSION_LABELS } from '../../types/auth'
import type { Team, TeamInput, User } from '../../types/auth'

interface TeamFormDialogProps {
  /** undefined = create mode. */
  team?: Team
  /** Users whose teamIds include this team (empty in create mode). */
  members: User[]
  pending: boolean
  error: string | null
  onSubmit: (input: TeamInput) => void
  onClose: () => void
}

export function TeamFormDialog({ team, members, pending, error, onSubmit, onClose }: TeamFormDialogProps) {
  const isEdit = team !== undefined
  const locked = isEdit && team.builtin

  const [name, setName] = useState(team?.name ?? '')
  const [description, setDescription] = useState(team?.description ?? '')
  const [permissions, setPermissions] = useState(team?.permissions ?? [])
  const [scopeAll, setScopeAll] = useState(team?.scopeAll ?? true)
  const [scopeServices, setScopeServices] = useState(team?.scopeServices ?? [])
  const [oidcGroups, setOidcGroups] = useState(team?.oidcGroups ?? [])
  const [localError, setLocalError] = useState<string | null>(null)

  const togglePermission = (perm: string, checked: boolean) => {
    setPermissions((current) => {
      const next = checked ? [...current, perm] : current.filter((p) => p !== perm)
      // Keep the canonical order so the payload is stable, but preserve any
      // permission string the frontend union does not know about yet
      // (appended after the canonical ones) instead of silently dropping it.
      const known = ALL_PERMISSIONS.filter((p) => next.includes(p))
      const unknown = next.filter((p) => !(ALL_PERMISSIONS as readonly string[]).includes(p))
      return [...known, ...unknown]
    })
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setLocalError(null)
    if (!name.trim()) {
      setLocalError('Name is required')
      return
    }
    // An empty list would give the team no service at all.
    if (!scopeAll && scopeServices.length === 0) {
      setLocalError('Add at least one service, or choose all services')
      return
    }
    onSubmit({
      name: name.trim(),
      description: description.trim(),
      permissions,
      scopeAll,
      scopeServices: scopeAll ? [] : scopeServices,
      oidcGroups,
    })
  }

  const title = isEdit ? `Edit ${team.name}` : 'New team'

  return (
    <Dialog open onClose={onClose} label={title}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogClose onClick={onClose} />
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto p-5" noValidate>
          <FieldRow id="team-name" label="Name" hint={locked ? 'Built-in team names cannot change' : undefined}>
            <input className="input" id="team-name" value={name} disabled={locked} required onChange={(e) => setName(e.target.value)} />
          </FieldRow>
          <FieldRow id="team-description" label="Description">
            <input className="input" id="team-description" value={description} onChange={(e) => setDescription(e.target.value)} />
          </FieldRow>

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1.5 text-label text-muted">Permissions{locked && ' (built-in, read only)'}</legend>
            {PERMISSION_GROUPS.map((group) => (
              <div key={group.label} className="flex flex-col gap-2 border border-rule p-3">
                <p className="text-small font-semibold">{group.label}</p>
                {group.permissions.map((perm) => (
                  <CheckRow key={perm} id={`team-perm-${perm.replace(':', '-')}`} label={perm} hint={PERMISSION_LABELS[perm]} checked={permissions.includes(perm)} disabled={locked} onChange={(c) => togglePermission(perm, c)} />
                ))}
              </div>
            ))}
          </fieldset>

          <div className="flex flex-col items-start gap-2">
            <p className="text-label text-muted">Services</p>
            {locked ? (
              <p className="text-small">All services</p>
            ) : (
              <Segmented label="Services" options={[{ value: 'all', label: 'All services' }, { value: 'some', label: 'Only some' }]} value={scopeAll ? 'all' : 'some'} onChange={(v) => setScopeAll(v === 'all')} />
            )}
            {!scopeAll && (
              <div className="w-full">
                <label htmlFor="team-services" className="sr-only">Service names</label>
                <ChipInput id="team-services" values={scopeServices} onChange={setScopeServices} placeholder="Exact service name, then Enter" />
              </div>
            )}
          </div>

          <FieldRow id="team-oidc-groups" label="OIDC groups" hint="Identity provider groups mapped to this team at sign-in. Press Enter after each group.">
            <ChipInput id="team-oidc-groups" values={oidcGroups} onChange={setOidcGroups} placeholder="e.g. platform-engineering" />
          </FieldRow>

          {isEdit && (
            <p className="text-caption text-muted">
              {members.length ? `Members: ${members.map((m) => m.username).join(', ')}. ` : 'No member. '}
              Edit membership from the Users page.
            </p>
          )}

          <FormError message={localError ?? error} />
          <div className="flex gap-2">
            <button type="submit" className="btn-primary" disabled={pending}>{isEdit ? 'Save' : 'Create team'}</button>
            <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
