import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog'

interface NameDialogProps {
  title: string
  description: string
  action: string
  /** What is asked; the user's name by default. */
  label?: string
  placeholder?: string
  type?: 'text' | 'url'
  onConfirm: (value: string) => void
  onClose: () => void
}

/** Asks for one value, usually who approves, locks or closes. */
export default function NameDialog({ title, description, action, label = 'Your name', placeholder = 'john.doe', type = 'text', onConfirm, onClose }: NameDialogProps) {
  const [value, setValue] = useState('')
  return (
    <Dialog open onClose={onClose} label={title}>
      <DialogContent className="mx-auto max-w-md">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <form className="flex flex-col gap-4 p-5" onSubmit={(e) => { e.preventDefault(); if (value.trim()) onConfirm(value.trim()) }}>
          <p className="text-body text-ink-2 [overflow-wrap:anywhere]">{description}</p>
          <label className="flex flex-col gap-1.5">
            <span className="text-label text-muted">{label}</span>
            <input autoFocus required type={type} className="input" placeholder={placeholder} value={value} onChange={(e) => setValue(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="btn-primary" disabled={!value.trim()}>{action}</button>
            <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
