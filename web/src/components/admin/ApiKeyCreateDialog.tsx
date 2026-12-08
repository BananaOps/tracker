import { useEffect, useState, type FormEvent } from 'react'
import { Check, Copy } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog'
import { FieldRow, FormError } from './adminUi'
import type { CreateApiKeyInput, CreateApiKeyResult, Team } from '../../types/auth'

interface ApiKeyCreateDialogProps {
  teams: Team[]
  /** Admins may create keys that are not bound to a team. */
  canCreateGlobal: boolean
  pending: boolean
  error: string | null
  /** Set after a successful creation: switches to the secret reveal view. */
  result: CreateApiKeyResult | null
  onSubmit: (input: CreateApiKeyInput) => void
  onClose: () => void
}

export function ApiKeyCreateDialog({ teams, canCreateGlobal, pending, error, result, onSubmit, onClose }: ApiKeyCreateDialogProps) {
  const [name, setName] = useState('')
  const [teamId, setTeamId] = useState(teams[0]?.id ?? '')
  const [expiresAt, setExpiresAt] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(t)
  }, [copied])

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setLocalError(null)
    if (!name.trim()) {
      setLocalError('Name is required')
      return
    }
    if (teamId === '' && !canCreateGlobal) {
      setLocalError('Select a team')
      return
    }
    const input: CreateApiKeyInput = { name: name.trim(), teamId }
    if (expiresAt) {
      const d = new Date(expiresAt)
      if (Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) {
        setLocalError('Expiration must be a future date')
        return
      }
      input.expiresAt = d.toISOString()
    }
    onSubmit(input)
  }

  const copy = async () => {
    if (!result) return
    try {
      await navigator.clipboard.writeText(result.secret)
      setCopied(true)
    } catch {
      setLocalError('Clipboard unavailable: select the secret and copy it manually')
    }
  }

  const title = result ? 'API key created' : 'New API key'

  return (
    <Dialog open onClose={onClose} label={title}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogClose onClick={onClose} />
        </DialogHeader>

        {result ? (
          <div className="flex flex-col gap-4 p-5">
            <p className="border border-current bg-status-warn-wash px-3 py-2 text-small text-status-warn">This secret is shown once. Store it now; Tracker keeps only its prefix.</p>
            <div className="flex items-center gap-2">
              <code className="block flex-1 select-all break-all bg-raised px-3 py-2 text-data">{result.secret}</code>
              <button type="button" className="btn-secondary shrink-0" onClick={() => void copy()}>
                {copied ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : <Copy aria-hidden="true" className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="text-caption text-muted">Send it in the <code className="font-mono">X-Api-Key</code> header. Key <span className="font-mono">{result.apiKey.prefix}</span> ({result.apiKey.name}).</p>
            <FormError message={localError} />
            <button type="button" className="btn-primary self-start" onClick={onClose}>Done</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto p-5" noValidate>
            <FieldRow id="apikey-name" label="Name" hint="Where the key is used, e.g. gitlab-ci or argo-sync.">
              <input className="input" id="apikey-name" value={name} required onChange={(e) => setName(e.target.value)} />
            </FieldRow>
            <FieldRow id="apikey-team" label="Team" hint="The key inherits the team permissions and scope.">
              <select id="apikey-team" className="select" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                {canCreateGlobal && <option value="">Global (all services, admins only)</option>}
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </FieldRow>
            <FieldRow id="apikey-expires" label="Expires at (optional)" hint="Leave empty for a key that never expires.">
              <input className="input" id="apikey-expires" type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            </FieldRow>
            <FormError message={localError ?? error} />
            <div className="flex gap-2">
              <button type="submit" className="btn-primary" disabled={pending}>Create key</button>
              <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
