import { useState, type KeyboardEvent } from 'react'
import { X } from 'lucide-react'

interface ChipInputProps {
  id: string
  values: string[]
  onChange: (values: string[]) => void
  placeholder?: string
  disabled?: boolean
  /** Values to pick from; anything else can be typed. */
  suggestions?: string[]
}

/** Free-text list editor: Enter or comma adds a value, chips remove one. */
export function ChipInput({ id, values, onChange, placeholder = 'Type and press Enter', disabled = false, suggestions }: ChipInputProps) {
  const [draft, setDraft] = useState('')

  const commit = () => {
    const v = draft.trim()
    setDraft('')
    if (!v) return
    onChange(values.includes(v) ? values : [...values, v])
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      commit()
    }
  }

  return (
    <div className="space-y-2">
      {values.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {values.map((v) => (
            <span key={v} className="inline-flex items-center gap-1 bg-raised px-2 py-0.5 text-xs">
              {v}
              {!disabled && (
                <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className="cursor-pointer text-ink-2 hover:text-ink">
                  <X className="w-3 h-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      <input
        id={id}
        className="input"
        list={suggestions && `${id}-list`}
        autoComplete="off"
        value={draft}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={commit}
      />
      {suggestions && <datalist id={`${id}-list`}>{suggestions.filter((s) => !values.includes(s)).map((s) => <option key={s} value={s} />)}</datalist>}
    </div>
  )
}
