import { format } from 'date-fns'
import { BadgeCheck } from 'lucide-react'
import { useEventSheet } from '@/contexts/eventSheet'
import { eventStart } from '@/lib/events'
import { getEnvironmentLabel, isEventApproved } from '@/lib/eventUtils'
import { EVENT_TYPES, toTypeKey } from '@/lib/status'
import { cn } from '@/lib/utils'
import type { Event } from '@/types/api'
import { Avatar } from '../ui/panel'
import { EventTypeIcon } from './EventTypeIcon'
import { EnvStamp, ImpactMark, PriorityStamp, StatusStamp } from './Stamps'

const rowClass = 'w-full cursor-pointer border-b border-rule text-left transition-colors last:border-b-0 -outline-offset-2 hover:bg-raised'
const selectedClass = 'bg-selected shadow-[inset_3px_0_0_var(--now)]'
const COLUMNS = 'grid items-center gap-3.5 px-4'
const TIMED = 'grid-cols-[46px_minmax(0,1fr)_auto] lg:grid-cols-[46px_minmax(0,1fr)_128px_58px_30px_158px]'
const DATED = 'grid-cols-[92px_minmax(0,1fr)_auto] lg:grid-cols-[92px_minmax(0,1fr)_128px_58px_30px_158px]'

interface EventTableProps {
  events: Event[]
  /** Events the drawer steps through; defaults to the table's. */
  list?: Event[]
  /** The date shown in the first column. */
  dateOf?: (event: Event) => Date | null
  /** Writes the day too, for lists that are not grouped by day. */
  dated?: boolean
}

/** Column titles of EventTable. */
export function EventTableHead({ dated }: { dated?: boolean }) {
  return (
    <div aria-hidden="true" className={cn(COLUMNS, dated ? DATED : TIMED, 'border-b border-rule py-2 text-label text-muted')}>
      <span>Time</span>
      <span>Event</span>
      <span className="hidden lg:block">Environment</span>
      <span className="hidden lg:block">Prio.</span>
      <span className="hidden lg:block">Own.</span>
      <span>Status</span>
    </div>
  )
}

/** The event list of the application: one line per event, opening its sheet. */
export function EventTable({ events, list = events, dateOf = eventStart, dated }: EventTableProps) {
  const { selectedId, openEvent } = useEventSheet()
  return (
    <div>
      {events.map((event, i) => {
        const a = event.attributes
        const date = dateOf(event)
        const type = EVENT_TYPES[toTypeKey(a.type)]
        return (
          <button key={event.metadata?.id ?? i} type="button" onClick={() => openEvent(event, list)} className={cn(rowClass, COLUMNS, dated ? DATED : TIMED, 'py-2.5', selectedId && event.metadata?.id === selectedId && selectedClass)}>
            <span className="text-data text-muted">{date ? format(date, dated ? 'd MMM HH:mm' : 'HH:mm') : '—'}</span>
            <span className="flex min-w-0 items-center gap-3">
              <EventTypeIcon type={a.type} size={19} />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-body-strong">{event.title}</span>
                <span className="flex min-w-0 items-center gap-2 text-xs text-muted">
                  <span className="truncate"><span className={type.text}>{type.label}</span> · {a.service}</span>
                  {a.impact && <ImpactMark />}
                  {isEventApproved(event) && <span className="inline-flex items-center gap-1 text-status-ok"><BadgeCheck aria-hidden="true" className="h-3.5 w-3.5" />Approved</span>}
                </span>
              </span>
            </span>
            <span className="hidden lg:block"><EnvStamp env={a.environment} quiet /></span>
            <span className="hidden lg:block"><PriorityStamp priority={a.priority} quiet /></span>
            <span className="hidden lg:block"><Avatar name={a.owner} /></span>
            <span><StatusStamp status={a.status} /></span>
          </button>
        )
      })}
    </div>
  )
}

interface EventLinesProps {
  events: Event[]
  /** What the right column shows. */
  meta: 'environment' | 'status'
  dateFormat?: (date: Date) => string
}

/** Short event list for side panels. */
export function EventLines({ events, meta, dateFormat = (date) => format(date, 'HH:mm') }: EventLinesProps) {
  const { selectedId, openEvent } = useEventSheet()
  return (
    <div>
      {events.map((event, i) => {
        const date = eventStart(event)
        return (
          <button
            key={event.metadata?.id ?? i}
            type="button"
            onClick={() => openEvent(event, events)}
            className={cn(rowClass, 'grid grid-cols-[auto_18px_minmax(0,1fr)_auto] items-center gap-2.5 px-4 py-2.5', selectedId && event.metadata?.id === selectedId && selectedClass)}
          >
            <span className="min-w-[42px] text-data text-muted">{date ? dateFormat(date) : '—'}</span>
            <EventTypeIcon type={event.attributes.type} size={17} />
            <span className="flex min-w-0 items-center gap-2 text-[13px] font-semibold"><span className="truncate">{event.title}</span>{event.attributes.impact && <ImpactMark compact />}</span>
            {meta === 'status' ? <StatusStamp status={event.attributes.status} /> : <span className="text-xs text-muted">{getEnvironmentLabel(event.attributes.environment)}</span>}
          </button>
        )
      })}
    </div>
  )
}
