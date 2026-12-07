import { format } from 'date-fns'

interface DateTimePickerProps {
  date?: Date
  setDate: (date: Date | undefined) => void
  /** Accessible name. */
  label?: string
}

/** Date and time, with the picker of the browser. */
export function DateTimePicker({ date, setDate, label }: DateTimePickerProps) {
  return (
    <input
      type="datetime-local"
      aria-label={label}
      className="input font-mono text-xs"
      value={date ? format(date, "yyyy-MM-dd'T'HH:mm") : ''}
      onChange={(e) => setDate(e.target.value ? new Date(e.target.value) : undefined)}
    />
  )
}
