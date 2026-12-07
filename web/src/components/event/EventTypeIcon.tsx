import { EVENT_TYPES, toTypeKey, type TypeKey } from '@/lib/status'
import { cn } from '@/lib/utils'

// Drawings of docs/design-system, on a 24 px grid. The orbit of the drift is dashed.
const PATHS: Record<TypeKey, [solid: string, dashed?: string]> = {
  deployment: ['M12 2.5c2.8 2.2 4 5.3 4 9V17H8v-5.5c0-3.7 1.2-6.8 4-9zM10.2 10a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0M8 12.5 5 15.5V19l3-2M16 12.5l3 3V19l-3-2M10.5 19.5c0 1.2.6 2.1 1.5 2.8.9-.7 1.5-1.6 1.5-2.8'],
  operation: ['M9.5 9.5h5v5h-5zM2.5 10h4.5v4H2.5zM17 10h4.5v4H17zM7 12h2.5M14.5 12H17M12 9.5V6.5M9.5 4.6a3.5 3.5 0 0 1 5 0'],
  drift: ['M10.5 14a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M15 8.5l4.5-4.5M16 4h3.5v3.5', 'M3 14a9 4.5 0 1 0 18 0a9 4.5 0 1 0-18 0'],
  incident: ['M14 10a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM3 3l7.2 7.2M8 2.5l4.6 4.6M2.5 8l4.6 4.6M13 14h.01M15.5 16.5h.01'],
  rpa_usage: ['M6 7h12a2 2 0 0 1 2 2v6H4V9a2 2 0 0 1 2-2zM12 7V3.5M10 3.5h4M9 11h.01M15 11h.01M5.5 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0M14.5 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0'],
}

interface Props {
  type?: string
  size?: number
  className?: string
}

/** The icon of an event type, in its colour. Decorative: write the type next to it, or pass a title on the parent. */
export function EventTypeIcon({ type, size = 18, className }: Props) {
  const key = toTypeKey(type)
  const [solid, dashed] = PATHS[key]
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn('shrink-0', EVENT_TYPES[key].text, className)}
    >
      <path d={solid} />
      {dashed && <path d={dashed} strokeDasharray="2.4 2.6" />}
    </svg>
  )
}

/** Type as a tinted tag, for the event sheet and the cards. */
export function TypeTag({ type, className }: { type?: string; className?: string }) {
  const { label, text, tint } = EVENT_TYPES[toTypeKey(type)]
  return (
    <span className={cn('inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-xs pl-1.5 pr-2 text-xs font-bold', text, tint, className)}>
      <EventTypeIcon type={type} size={15} />
      {label}
    </span>
  )
}
