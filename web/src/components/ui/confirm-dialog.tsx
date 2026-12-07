import type { ReactNode } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './dialog'

/** Asks before something is lost. */
export default function ConfirmDialog({ title, action, children, onConfirm, onClose }: { title: string; action: string; children: ReactNode; onConfirm: () => void; onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} label={title}>
      <DialogContent className="mx-auto max-w-md">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <div className="flex flex-col gap-4 p-5">
          <div className="text-body text-ink-2 [overflow-wrap:anywhere]">{children}</div>
          <div className="flex gap-2">
            <button type="button" className="btn-primary border-critical! bg-critical! text-on-critical!" onClick={onConfirm}>{action}</button>
            <button type="button" autoFocus className="btn-secondary" onClick={onClose}>Cancel</button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
