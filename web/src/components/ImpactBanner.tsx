import { useEventSheet } from '../contexts/eventSheet'
import { useNow } from '../hooks/useNow'
import { eventStart, formatDuration, hasOngoingImpact } from '../lib/events'
import type { Event } from '../types/api'
import { ImpactIcon } from './event/Stamps'
import { LiveDot } from './ui/panel'

/** Shown on every page while an event affects users. */
export default function ImpactBanner({ events }: { events: Event[] }) {
  const { openEvent } = useEventSheet()
  const now = useNow()
  const ongoing = events
    .filter((event) => hasOngoingImpact(event, now))
    .sort((a, b) => eventStart(b)!.getTime() - eventStart(a)!.getTime())
  const latest = ongoing[0]
  if (!latest) return null

  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-impact-line bg-impact-wash px-4 py-2 lg:px-space-7">
      <LiveDot tone="critical" />
      <span className="flex items-center gap-1.5 text-[13px] font-semibold text-impact"><ImpactIcon />User impact in progress</span>
      <span className="min-w-0 truncate text-[13px]">{latest.title} · <span className="text-ink-2">{latest.attributes.service}</span></span>
      <span className="text-data text-impact">T+{formatDuration(now.getTime() - eventStart(latest)!.getTime())}</span>
      {ongoing.length > 1 && <span className="text-data text-impact">+{ongoing.length - 1} more</span>}
      <button type="button" onClick={() => openEvent(latest, ongoing)} className="ml-auto h-control-sm cursor-pointer border border-impact-line px-3 text-xs font-semibold text-impact hover:bg-impact-wash">See details</button>
    </div>
  )
}
