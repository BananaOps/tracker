import type { ReactNode } from 'react'
import { EmptyState, Loading } from '../ui/panel'

/** The state of a list, in place of its table. Nothing when there are rows. */
export function ListState({ query, empty, error }: { query: { isPending: boolean; isError: boolean }; empty: string; error: string }) {
  if (query.isPending) return <Loading />
  return <EmptyState title={query.isError ? error : empty} />
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return <p role="alert" className="border border-current bg-status-fail-wash px-3 py-2 text-small text-status-fail">{message}</p>
}

export function FieldRow({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-label text-muted">{label}</label>
      {children}
      {hint && <p className="text-caption text-muted">{hint}</p>}
    </div>
  )
}

export function CheckRow({ id, label, hint, checked, disabled, onChange }: { id: string; label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex items-start gap-2.5">
      <input id={id} type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-action" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <div className="min-w-0 text-small">
        <label htmlFor={id}>{label}</label>
        {hint && <p className="text-caption text-muted">{hint}</p>}
      </div>
    </div>
  )
}
