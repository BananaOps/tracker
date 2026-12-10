import { useId, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import ChipSelect, { type ChipOption } from '../ChipSelect'
import FormPanel from '../FormPanel'
import { FormError } from '../admin/adminUi'
import { PageBody, Panel } from '../ui/panel'

/** Where a creation form is shown: in a drawer, or on its own page. */
export interface FormPlace {
  asPanel?: boolean
  onClose?: () => void
  onSuccess?: () => void
}

interface FormShellProps {
  asPanel?: boolean
  icon: ReactNode
  title: string
  subtitle: string
  submitLabel: string
  pending: boolean
  error?: string | null
  onSubmit: () => void
  onCancel: () => void
  children: ReactNode
}

/** The frame of a form: a drawer or a page, with the same content. */
export function FormShell({ asPanel, icon, title, subtitle, submitLabel, pending, error, onSubmit, onCancel, children }: FormShellProps) {
  const submit = (e: FormEvent) => { e.preventDefault(); onSubmit() }
  if (asPanel) {
    return (
      <FormPanel size="lg" icon={icon} title={title} subtitle={subtitle} submitLabel={submitLabel} submitting={pending} error={error} onClose={onCancel} onSubmit={submit}>
        <div className="flex flex-col gap-4">{children}</div>
      </FormPanel>
    )
  }
  return (
    <PageBody className="max-w-4xl">
      <div><h1 className="text-display-lg">{title}</h1><p className="text-small text-muted">{subtitle}</p></div>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {children}
        <FormError message={error ?? null} />
        <div className="flex gap-2">
          <button type="submit" disabled={pending} className="btn-primary">{submitLabel}</button>
          <button type="button" onClick={onCancel} className="btn-secondary">Cancel</button>
        </div>
      </form>
    </PageBody>
  )
}

export function FormSection({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return <Panel title={title} aside={aside} padded><div className="flex flex-col gap-4">{children}</div></Panel>
}

/** Two fields side by side, when there is room. */
export const FieldGrid = ({ children }: { children: ReactNode }) => <div className="grid gap-4 md:grid-cols-2">{children}</div>

export function Field({ label, required, hint, className, children }: { label: string; required?: boolean; hint?: string; className?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-label text-muted">{label}{required && <span aria-hidden="true" className="text-status-fail"> *</span>}</label>
      {children(id)}
      {hint && <p className="text-caption text-muted">{hint}</p>}
    </div>
  )
}

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  label: string
  hint?: string
  value?: string | number
  onChange: (value: string) => void
  /** Values to pick from; anything else can be typed. */
  suggestions?: string[]
}

export function TextField({ label, hint, required, value, onChange, suggestions, className, ...props }: TextFieldProps) {
  return (
    <Field label={label} required={required} hint={hint} className={className}>
      {(id) => (
        <>
          <input id={id} className="input" required={required} value={value ?? ''} onChange={(e) => onChange(e.target.value)} list={suggestions && `${id}-list`} autoComplete={suggestions && 'off'} {...props} />
          {suggestions && <datalist id={`${id}-list`}>{suggestions.map((s) => <option key={s} value={s} />)}</datalist>}
        </>
      )}
    </Field>
  )
}

export function TextArea({ label, required, value, onChange, placeholder, rows = 3 }: { label: string; required?: boolean; value?: string; onChange: (value: string) => void; placeholder?: string; rows?: number }) {
  return (
    <Field label={label} required={required}>
      {(id) => <textarea id={id} rows={rows} className="input h-auto py-2" required={required} placeholder={placeholder} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  )
}

export function SelectField({ label, value, onChange, className, children }: { label: string; value?: string; onChange: (value: string) => void; className?: string; children: ReactNode }) {
  return (
    <Field label={label} className={className}>
      {(id) => <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>}
    </Field>
  )
}

export function ChipField<T extends string>({ label, options, value, onChange }: { label: string; options: ChipOption<T>[]; value: T; onChange: (value: T) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-label text-muted">{label}</span>
      <ChipSelect ariaLabel={label} options={options} value={value} onChange={onChange} />
    </div>
  )
}

interface RowsProps<T> {
  title: string
  empty: string
  /** Names a row for its remove button: "channel". */
  item: string
  rows: T[]
  blank: T
  onChange: (rows: T[]) => void
  children: (row: T, edit: (changes: Partial<T>) => void) => ReactNode
}

/** A list edited in place: each row holds its fields. */
export function RowsSection<T extends object>({ title, empty, item, rows, blank, onChange, children }: RowsProps<T>) {
  return (
    <FormSection title={title} aside={<button type="button" className="btn-secondary ml-auto h-control-sm text-xs" onClick={() => onChange([...rows, blank])}>Add {item}</button>}>
      {rows.length === 0 && <p className="text-small text-muted">{empty}</p>}
      {rows.map((row, i) => (
        <div key={i} role="group" aria-label={`${title} ${i + 1}`} className="flex items-start gap-2 border-b border-rule pb-4 last:border-b-0 last:pb-0">
          <div className="min-w-0 flex-1">{children(row, (changes) => onChange(rows.map((r, j) => (j === i ? { ...r, ...changes } : r))))}</div>
          <button type="button" aria-label={`Remove ${item} ${i + 1}`} className="btn-ghost mt-5 h-control-sm w-control-sm px-0" onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 aria-hidden="true" className="h-3.5 w-3.5" /></button>
        </div>
      ))}
    </FormSection>
  )
}
