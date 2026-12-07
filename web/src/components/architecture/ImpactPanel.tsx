import { useState } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import type { Impact, Reached, ServiceGraph } from '@/lib/architecture'
import { eventStart, isRunning } from '@/lib/events'
import { toStatusFamily } from '@/lib/status'
import { cn } from '@/lib/utils'
import type { Catalog, Event } from '@/types/api'
import { EventLines } from '../event/EventRows'
import { SlaStamp } from '../SlaStamp'
import { ViewTabs } from '../ui/panel'

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`
const DAY = 86_400_000

function Heading({ children }: { children: string }) {
  return <h3 className="px-4 pb-1.5 pt-4 text-label text-muted">{children}</h3>
}

function ServiceList({ services, graph, origin, onSelect }: { services: Reached[]; graph: ServiceGraph; origin: string; onSelect: (name: string) => void }) {
  return (
    <ul className="border-y border-rule">
      {services.map(({ name, via }) => {
        const catalog = graph.services.get(name)
        return (
          <li key={name} className="border-b border-rule last:border-b-0">
            <button type="button" onClick={() => onSelect(name)} className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2 text-left -outline-offset-2 hover:bg-raised">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[13px] font-semibold">{name}</span>
                <span className="truncate text-xs text-muted">{[catalog ? catalog.owner || 'No owner' : 'Not in the catalog', via !== origin && `via ${via}`].filter(Boolean).join(' · ')}</span>
              </span>
              {catalog?.sla?.level && <SlaStamp level={catalog.sla.level} />}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

interface ImpactPanelProps {
  impact: Impact
  graph: ServiceGraph
  events: Event[]
  now: Date
  onSelect: (name: string) => void
  onClose: () => void
}

/** What a failure of the service means, who to call, and what may be causing it. */
export default function ImpactPanel({ impact, graph, events, now, onSelect, onClose }: ImpactPanelProps) {
  const [tab, setTab] = useState<'impact' | 'needs'>('impact')
  const { name, catalog, affected, direct, critical, needs } = impact
  const cascade = affected.length - direct

  const teams = new Map<string, { services: string[]; channels: Map<string, string> }>()
  for (const service of affected) {
    const entry = graph.services.get(service.name)
    const owner = entry?.owner || 'No owner'
    const team = teams.get(owner) ?? { services: [], channels: new Map<string, string>() }
    team.services.push(service.name)
    entry?.communicationChannels?.forEach((channel) => team.channels.set(channel.url, channel.name))
    teams.set(owner, team)
  }

  // Under way, or changed in the last 24 hours, on the service and on what it needs.
  const scope = new Set([name, ...needs.map((service) => service.name)])
  const activity = events
    .filter((event) => {
      const start = eventStart(event)
      if (!start || start > now || !scope.has(event.attributes.service) || toStatusFamily(event.attributes.status) === 'plan') return false
      return isRunning(event, now) || now.getTime() - start.getTime() < DAY
    })
    .sort((a, b) => eventStart(b)!.getTime() - eventStart(a)!.getTime())

  const extras = (entry: Catalog) => [
    ...[...(graph.deliverables.get(entry.name) ?? [])].filter((item) => !entry.usedDeliverables?.some((used) => used.name === item)).map((item) => ({ key: `l-${item}`, label: item, detail: 'dependency' })),
    ...(entry.usedDeliverables ?? []).map((item) => ({ key: `d-${item.name}`, label: item.name, detail: `${item.type} ${item.versionUsed}` })),
    ...(entry.infrastructureResources ?? []).map((item) => ({ key: `r-${item.id}`, label: item.name, detail: [item.provider, item.type.replace(/_/g, ' ')].filter(Boolean).join(' · ') })),
  ]
  const resources = catalog ? extras(catalog) : []

  return (
    <div className="pb-4">
      <div className="flex items-start gap-2 px-4 pt-3.5">
        <div className="min-w-0 flex-1">
          <h2 className="text-title [overflow-wrap:anywhere]">{name}</h2>
          <p className="text-small text-muted">{catalog ? [catalog.type, catalog.owner].filter(Boolean).join(' · ') : 'Named as a dependency, but not in the catalog'}</p>
        </div>
        <button type="button" aria-label="Back to the whole map" onClick={onClose} className="btn-ghost h-[30px] w-[30px] px-0"><X aria-hidden="true" className="h-4 w-4" /></button>
      </div>
      {catalog && (
        <div className="flex items-center gap-2.5 px-4 pt-2.5">
          {catalog.sla?.level && <SlaStamp level={catalog.sla.level} />}
          <Link to={`/catalog/${encodeURIComponent(name)}`} className="text-xs font-medium text-ink-2 underline underline-offset-2 hover:text-ink">Service sheet</Link>
          <Link to={`/events/timeline?service=${encodeURIComponent(name)}&days=30`} className="text-xs font-medium text-ink-2 underline underline-offset-2 hover:text-ink">Events</Link>
        </div>
      )}

      <ViewTabs label="Service relations" className="mt-2 px-1" value={tab} onChange={setTab} tabs={[{ value: 'impact', label: 'If it fails', count: affected.length }, { value: 'needs', label: 'What it needs', count: needs.length }]} />

      {tab === 'impact' ? (
        <>
          <p className={cn('mx-4 mt-3.5 border px-3.5 py-2.5 text-small', affected.length ? 'border-impact-line bg-impact-wash' : 'border-rule')}>
            {affected.length === 0 ? (
              'No declared service depends on it: a failure stays contained.'
            ) : (
              <><b className="text-impact">{plural(affected.length, 'service')} affected</b>: {direct} directly{cascade > 0 && `, ${cascade} in cascade`}.{critical > 0 && <> <b>{critical} with a critical SLA.</b></>}</>
            )}
          </p>
          {direct > 0 && <><Heading>Fails directly</Heading><ServiceList services={affected.filter((s) => s.depth === 1)} graph={graph} origin={name} onSelect={onSelect} /></>}
          {cascade > 0 && <><Heading>Fails in cascade</Heading><ServiceList services={affected.filter((s) => s.depth > 1)} graph={graph} origin={name} onSelect={onSelect} /></>}
          {teams.size > 0 && (
            <>
              <Heading>Teams to notify</Heading>
              <ul className="flex flex-col gap-2.5 px-4">
                {[...teams].sort((a, b) => b[1].services.length - a[1].services.length).map(([owner, team]) => (
                  <li key={owner} className="flex flex-col gap-0.5 text-small">
                    <span><b className="font-semibold">{owner}</b> <span className="text-muted">· {team.services.join(', ')}</span></span>
                    {team.channels.size > 0 && (
                      <span className="flex flex-wrap gap-x-3">
                        {[...team.channels].map(([url, channel]) => <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="text-xs text-ink-2 underline underline-offset-2 hover:text-ink">{channel}</a>)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      ) : (
        <>
          {needs.length === 0 && <p className="mx-4 mt-3.5 border border-rule px-3.5 py-2.5 text-small">It depends on no other service.</p>}
          {needs.some((s) => s.depth === 1) && <><Heading>Needs directly</Heading><ServiceList services={needs.filter((s) => s.depth === 1)} graph={graph} origin={name} onSelect={onSelect} /></>}
          {needs.some((s) => s.depth > 1) && <><Heading>Needs indirectly</Heading><ServiceList services={needs.filter((s) => s.depth > 1)} graph={graph} origin={name} onSelect={onSelect} /></>}
          {resources.length > 0 && (
            <>
              <Heading>Deliverables and infrastructure</Heading>
              <ul className="flex flex-col gap-1 px-4 text-small">
                {resources.map((item) => <li key={item.key} className="flex justify-between gap-3"><span className="truncate">{item.label}</span><span className="whitespace-nowrap text-data-sm text-muted">{item.detail}</span></li>)}
              </ul>
            </>
          )}
        </>
      )}

      <Heading>{needs.length ? 'Last 24 h, here and on what it needs' : 'Last 24 h on this service'}</Heading>
      {activity.length ? <div className="border-y border-rule"><EventLines events={activity.slice(0, 6)} meta="status" /></div> : <p className="px-4 text-small text-muted">Nothing under way and no recent change.</p>}
    </div>
  )
}
