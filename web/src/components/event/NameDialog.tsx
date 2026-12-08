import { useState } from 'react'
import { useAuth } from '../../contexts/auth'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog'

interface NameDialogProps {
  title: string
  description: string
  action: string
  /** What is asked. Without it, who acts: the signed-in user, or a name to type. */
  label?: string
  placeholder?: string
  type?: 'text' | 'url'
  onConfirm: (value: string) => void
  onClose: () => void
}

/** Asks for one value, usually who approves, locks or closes. */
export default function NameDialog({ title, description, action, label, placeholder = 'john.doe', type = 'text', onConfirm, onClose }: NameDialogProps) {
  const { principal } = useAuth()
  const me = !label && principal.kind === 'user' ? principal.username : ''
  const [value, setValue] = useState(me)
  return (
    <Dialog open onClose={onClose} label={title}>
      <DialogContent className="mx-auto max-w-md">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <form className="flex flex-col gap-4 p-5" onSubmit={(e) => { e.preventDefault(); if (value.trim()) onConfirm(value.trim()) }}>
          <p className="text-body text-ink-2 [overflow-wrap:anywhere]">{description}</p>
          {me ? <p className="text-small text-muted">As <span className="font-semibold text-ink">{principal.displayName || me}</span></p> : <label className="flex flex-col gap-1.5">
            <span className="text-label text-muted">{label ?? 'Your name'}</span>
            <input autoFocus required type={type} className="input" placeholder={placeholder} value={value} onChange={(e) => setValue(e.target.value)} />
          </label>}
          <div className="flex gap-2">
            <button type="submit" autoFocus={!!me} className="btn-primary" disabled={!value.trim()}>{action}</button>
            <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
