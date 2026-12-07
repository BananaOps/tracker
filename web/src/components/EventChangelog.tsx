import { format } from 'date-fns'
import type { ChangelogEntry } from '../types/api'

// Verb and dot colour of each change type.
const CHANGES: Record<string, [verb: string, dot: string]> = {
  created: ['created the event', 'bg-status-run'],
  updated: ['updated the event', 'bg-ink-2'],
  status_changed: ['changed the status', 'bg-status-run'],
  approved: ['approved the event', 'bg-status-ok'],
  rejected: ['rejected the event', 'bg-status-fail'],
  commented: ['commented', 'bg-ink-2'],
  linked: ['attached a link', 'bg-ink-2'],
  locked: ['locked the service', 'bg-status-warn'],
  unlocked: ['unlocked the service', 'bg-ink-2'],
}

export default function EventChangelog({ changelog }: { changelog?: ChangelogEntry[] }) {
  if (!changelog?.length) {
    return <p className="py-8 text-center text-small text-muted">No history yet.</p>
  }

  // Trier par date décroissante (plus récent en premier)
  const entries = [...changelog].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())

  return (
    <ol className="flex flex-col">
      {entries.map((entry, index) => {
        const type = String(entry.changeType).toLowerCase()
        const [verb, dot] = CHANGES[type] ?? [type.replace(/_/g, ' '), 'bg-ink-2']
        return (
          <li key={index} className="grid grid-cols-[16px_minmax(0,1fr)] gap-3 pb-4">
            <span aria-hidden="true" className={`ml-[3px] mt-[5px] h-[9px] w-[9px] rounded-full ${dot}`} />
            <div className="flex min-w-0 flex-col gap-1 [overflow-wrap:anywhere]">
              <span className="text-small"><b className="font-semibold">{entry.user || 'Someone'}</b> {verb}</span>
              {entry.field && entry.oldValue && entry.newValue && (
                <span className="text-data text-ink-2">{entry.field}: <s className="text-muted">{entry.oldValue}</s> → {entry.newValue}</span>
              )}
              <span className="text-data text-muted">{format(new Date(entry.timestamp), 'd MMM yyyy, HH:mm')}</span>
              {entry.comment && <p className="mt-1 bg-raised px-2.5 py-2 text-small text-ink-2">{entry.comment}</p>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
