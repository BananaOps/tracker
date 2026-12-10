import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, isSameDay, isToday } from 'date-fns'
import { BadgeCheck, ChevronDown, Lock, Maximize2, ShieldCheck, Trash2, Unlock } from 'lucide-react'
import { catalogApi, eventsApi, locksApi } from '@/lib/api'
import { convertEventForAPI } from '@/lib/apiConverters'
import { useCan } from '@/contexts/auth'
import { apiErrorMessage, needsJustification } from '@/lib/errors'
import { eventStart, eventWindow, formatDuration, isRunning } from '@/lib/events'
import { getEnvironmentLabel, getEventTypeLabel, getStatusLabel, isEventApproved } from '@/lib/eventUtils'
import { catalogListQuery } from '@/lib/queries'
import { findServiceLock } from '@/lib/locks'
import { toStatusFamily, toTypeKey, type TypeKey } from '@/lib/status'
import { cn } from '@/lib/utils'
import { useNow } from '@/hooks/useNow'
import { Environment, EventType, Priority, Status, type Event, type EventAttributes } from '@/types/api'
import { ChipInput } from '../admin/ChipInput'
import EventChangelog from '../EventChangelog'
import { EventLinkCards } from '../EventLinks'
import Toast from '../Toast'
import ConfirmDialog from '../ui/confirm-dialog'
import { DateTimePicker } from '../ui/date-time-picker'
import { Menu, MenuItem } from '../ui/menu'
import { Avatar, ViewTabs } from '../ui/panel'
import NameDialog from './NameDialog'
import { EnvStamp, ImpactIcon, PriorityStamp, Stamp, StatusStamp } from './Stamps'
import { TypeTag } from './EventTypeIcon'

// What closing an event of each type means.
const RESOLVE: Record<TypeKey, { label: string; status: Status }> = {
  deployment: { label: 'Mark as successful', status: Status.SUCCESS },
  operation: { label: 'Close operation', status: Status.DONE },
  drift: { label: 'Mark as fixed', status: Status.DONE },
  incident: { label: 'Resolve incident', status: Status.CLOSE },
  rpa_usage: { label: 'Mark as done', status: Status.DONE },
}

const STATUS_CHOICES = [
  Status.PLANNED, Status.WAITING_APPROVAL, Status.START, Status.IN_PROGRESS, Status.OPEN,
  Status.SUCCESS, Status.DONE, Status.CLOSE, Status.WARNING, Status.FAILURE, Status.ERROR,
]

interface EventSheetProps {
  event: Event
  /** The drawer folds the secondary sections; the page shows everything. */
  mode: 'drawer' | 'page'
  /** Previous, next and close buttons of the drawer. */
  controls?: ReactNode
  onClose?: () => void
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-label text-muted">{title}</h3>
      {children}
    </section>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-label text-muted">{label}</span>
      {children}
    </label>
  )
}

function When({ label, date, reference, fallback }: { label: string; date: Date | null; reference?: Date | null; fallback: string }) {
  const sameDay = !!date && (reference ? isSameDay(date, reference) : isToday(date))
  return (
    <div className="flex min-w-0 flex-col gap-0.5 border-r border-rule px-3 py-2.5 last:border-r-0">
      <span className="text-[11px] text-muted">{label}</span>
      <span className={cn('font-mono text-sm', !date && 'text-muted')}>{date ? format(date, 'HH:mm') : fallback}</span>
      {date && !sameDay && <span className="text-data-sm text-muted">{format(date, 'd MMM yyyy')}</span>}
    </div>
  )
}

/** Everything about one event, with its actions. Mount it with a key per event. */
export default function EventSheet({ event: initial, mode, controls, onClose }: EventSheetProps) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const now = useNow()
  const [event, setEvent] = useState(initial)
  const [draft, setDraft] = useState<Event | null>(null)
  const [tab, setTab] = useState<'details' | 'history'>('details')
  const [more, setMore] = useState(mode === 'page')
  const [frozen, setFrozen] = useState<{ next: Event; message: string; reason: string } | null>(null)
  const [prompt, setPrompt] = useState<'approve' | 'lock' | 'unlock' | 'delete' | null>(null)
  const [toast, setToast] = useState<{ message: string; tone?: 'error' } | null>(null)

  useEffect(() => setEvent(initial), [initial])

  const id = event.metadata?.id
  const attrs = event.attributes
  const type = toTypeKey(attrs.type)
  const family = toStatusFamily(attrs.status)
  const editing = draft !== null

  // Lists only carry the approvals: the full history is loaded here.
  const { data: history } = useQuery({
    queryKey: ['event-changelog', id],
    queryFn: () => eventsApi.getChangelog(id!),
    enabled: !!id,
    staleTime: 0,
  })
  const changelog = history?.changelog ?? event.changelog ?? []

  const canEdit = useCan('event:write', attrs.service)
  const canLock = useCan('lock:write', attrs.service)
  const canReadLocks = useCan('lock:read')
  const { data: locks, isLoading: locksLoading } = useQuery({ queryKey: ['event-locks'], queryFn: () => locksApi.list(), enabled: !!attrs.service && canReadLocks })
  const lock = findServiceLock(locks?.locks, attrs.service, attrs.environment)
  // Services to pick from when the event is edited.
  const canReadCatalog = useCan('catalog:read')
  const { data: services } = useQuery({ ...catalogListQuery, enabled: editing && canReadCatalog })

  const { data: catalog } = useQuery({
    queryKey: ['catalog', attrs.service],
    queryFn: () => catalogApi.get(attrs.service),
    enabled: !!attrs.service && more,
    retry: false,
    staleTime: 60_000,
  })
  // dependenciesOut: the services that depend on this one.
  const dependents = catalog?.dependenciesOut ?? []

  useEffect(() => {
    if (!onClose) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editing) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, editing])

  const fail = (fallback: string) => (err: unknown) => setToast({ message: apiErrorMessage(err, fallback), tone: 'error' })

  const update = useMutation({
    mutationFn: ({ next, approvedBy, justification }: { next: Event; message: string; approvedBy?: string; justification?: string }) =>
      approvedBy
        ? eventsApi.approve(id!, approvedBy)
        : eventsApi.update(id!, convertEventForAPI({ title: next.title, attributes: next.attributes, links: next.links }), justification),
    onSuccess: (saved, { message }) => {
      setEvent(saved)
      setDraft(null)
      setToast({ message })
      queryClient.invalidateQueries({ queryKey: ['events'] })
      queryClient.invalidateQueries({ queryKey: ['event', id] })
      queryClient.invalidateQueries({ queryKey: ['event-changelog', id] })
      // Starting or finishing an event locks or unlocks its service.
      queryClient.invalidateQueries({ queryKey: ['event-locks'] })
      queryClient.invalidateQueries({ queryKey: ['locks'] })
    },
    onError: (err, refused) => {
      if (needsJustification(err)) setFrozen({ ...refused, reason: apiErrorMessage(err, '') })
      else fail('The event could not be updated')(err)
    },
  })

  const patch = (changes: Partial<EventAttributes>, message: string) =>
    update.mutate({ next: { ...event, attributes: { ...attrs, ...changes } }, message })

  const toggleLock = useMutation({
    mutationFn: async (who: string) => {
      if (lock) return locksApi.unlock(lock.id)
      return locksApi.create({
        service: attrs.service,
        who,
        environment: String(attrs.environment ?? ''),
        // Only deployments and operations are lock resources.
        ...(type === 'deployment' || type === 'operation' ? { resource: type } : {}),
        ...(id ? { event_id: id } : {}),
      })
    },
    onSuccess: () => setToast({ message: `${attrs.service} is ${lock ? 'unlocked' : 'locked'}` }),
    onError: fail(lock ? 'The service could not be unlocked' : 'The service could not be locked'),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['event-locks'] })
      queryClient.invalidateQueries({ queryKey: ['locks'] })
    },
  })

  const remove = useMutation({
    mutationFn: () => eventsApi.delete(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] })
      // Its lock went with it.
      queryClient.invalidateQueries({ queryKey: ['event-locks'] })
      queryClient.invalidateQueries({ queryKey: ['locks'] })
      if (onClose) onClose()
      else navigate('/events/timeline')
    },
    onError: fail('The event could not be deleted'),
  })

  const confirmName = (name: string) => {
    if (prompt === 'approve') update.mutate({ next: event, message: 'Event approved', approvedBy: name })
    else toggleLock.mutate(name)
    setPrompt(null)
  }

  const editAttrs = (changes: Partial<EventAttributes>) => setDraft((d) => d && { ...d, attributes: { ...d.attributes, ...changes } })
  const editLinks = (changes: Partial<NonNullable<Event['links']>>) => setDraft((d) => d && { ...d, links: { ...d.links, ...changes } })

  const start = eventStart(event)
  const span = eventWindow(event)
  const end = attrs.endDate && span ? span.end : null
  const running = isRunning(event, now)
  const elapsed = start ? formatDuration(now.getTime() - start.getTime()) : ''
  const duration = running ? `T+${elapsed}` : end && start ? formatDuration(end.getTime() - start.getTime()) : '—'
  const approved = isEventApproved({ changelog }) || isEventApproved(event)
  const resolvable = family === 'run' || family === 'warn'
  const busy = update.isPending || toggleLock.isPending || remove.isPending
  const Title = mode === 'page' ? 'h1' : 'h2'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-[30px] shrink-0 items-center justify-between bg-action px-5 text-on-action">
        <span className="font-mono text-[11px] uppercase tracking-[0.08em]">Event sheet</span>
        {id && (
          <button
            type="button"
            title="Copy the event ID"
            onClick={() => navigator.clipboard?.writeText(id).then(() => setToast({ message: 'Event ID copied' }), () => undefined)}
            className="max-w-[60%] cursor-pointer truncate font-mono text-[11px] hover:underline"
          >
            TRK-{id.slice(-6).toUpperCase()}
          </button>
        )}
      </div>

      <div className="flex shrink-0 flex-col gap-3 border-b border-rule px-5 pt-3.5">
        <div className="flex items-center gap-2">
          <TypeTag type={attrs.type} />
          {approved && <Stamp className="bg-status-ok-wash text-status-ok"><BadgeCheck aria-hidden="true" className="h-3 w-3" />Approved</Stamp>}
          {lock && <Stamp className="bg-status-warn-wash text-status-warn" title={`Locked by ${lock.who}`}><Lock aria-hidden="true" className="h-3 w-3" />Locked</Stamp>}
          <span className="ml-auto flex gap-0.5">{controls}</span>
        </div>

        <div className="flex flex-col gap-1">
          {draft ? (
            <input aria-label="Title" className="input text-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          ) : (
            <Title className="text-title [overflow-wrap:anywhere]">{event.title}</Title>
          )}
          <p className="text-small text-muted">
            <Link to={`/catalog/${encodeURIComponent(attrs.service)}`} className="text-ink-2 underline-offset-2 hover:underline">{attrs.service}</Link>
            {attrs.source && ` · reported by ${attrs.source}`}
          </p>
        </div>

        {attrs.impact ? (
          <div className="flex items-center gap-3 border border-impact-line bg-impact-wash px-3.5 py-3">
            <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-critical text-on-critical"><ImpactIcon size={18} /></span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2 font-bold text-impact">User impact{running && <span className="text-data">T+{elapsed}</span>}</span>
              <span className="text-small">{running ? `Users of ${attrs.service} are affected.` : `Users of ${attrs.service} are in the scope of this event.`}</span>
            </span>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-small text-ink-2"><ShieldCheck aria-hidden="true" className="h-4 w-4 text-status-ok" />No user impact</p>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          {canEdit ? (
            <Menu
              ariaLabel={`Status: ${getStatusLabel(attrs.status)}. Change it`}
              className="inline-flex cursor-pointer items-center gap-1 text-ink-2 disabled:opacity-50"
              label={<StatusStamp status={attrs.status} />}
            >
              {(close) => STATUS_CHOICES.map((status) => (
                <MenuItem key={status} selected={status === attrs.status} onClick={() => { close(); if (status !== attrs.status) patch({ status }, 'Status updated') }}>
                  <StatusStamp status={status} />
                </MenuItem>
              ))}
            </Menu>
          ) : <StatusStamp status={attrs.status} />}
          <EnvStamp env={attrs.environment} />
          <PriorityStamp priority={attrs.priority} long />
        </div>

        <ViewTabs
          label="Event sections"
          className="-mx-3 border-b-0"
          tabs={[{ value: 'details', label: 'Details' }, { value: 'history', label: 'History', count: changelog.length }]}
          value={tab}
          onChange={setTab}
        />
      </div>

      <div className={cn('flex flex-1 flex-col gap-5 px-5 py-4.5', mode === 'drawer' && 'min-h-0 overflow-y-auto')}>
        {tab === 'history' && <EventChangelog changelog={changelog} />}

        {tab === 'details' && draft && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type">
                <select className="select" value={draft.attributes.type} onChange={(e) => editAttrs({ type: e.target.value as EventType })}>
                  {Object.values(EventType).map((value) => <option key={value} value={value}>{getEventTypeLabel(value)}</option>)}
                </select>
              </Field>
              <Field label="Environment">
                <select className="select" value={draft.attributes.environment} onChange={(e) => editAttrs({ environment: e.target.value as Environment })}>
                  {Object.values(Environment).map((value) => <option key={value} value={value}>{getEnvironmentLabel(value)}</option>)}
                </select>
              </Field>
              <Field label="Service">
                <input className="input" required list="event-sheet-services" autoComplete="off" value={draft.attributes.service} onChange={(e) => editAttrs({ service: e.target.value })} />
                <datalist id="event-sheet-services">{services?.catalogs.map((c) => <option key={c.name} value={c.name} />)}</datalist>
              </Field>
              <Field label="Owner">
                <input className="input" value={draft.attributes.owner ?? ''} onChange={(e) => editAttrs({ owner: e.target.value })} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Priority">
                <select className="select" value={draft.attributes.priority} onChange={(e) => editAttrs({ priority: e.target.value as Priority })}>
                  <option value={Priority.P1}>P1 · Critical</option>
                  <option value={Priority.P2}>P2 · High</option>
                  <option value={Priority.P3}>P3 · Medium</option>
                  <option value={Priority.P4}>P4 · Low</option>
                  <option value={Priority.P5}>P5 · Minimal</option>
                </select>
              </Field>
              <Field label="Status">
                <select className="select" value={draft.attributes.status} onChange={(e) => editAttrs({ status: e.target.value as Status })}>
                  {Object.values(Status).map((status) => <option key={status} value={status}>{getStatusLabel(status)}</option>)}
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-label text-muted">Start</span>
                <DateTimePicker label="Start" date={draft.attributes.startDate ? new Date(draft.attributes.startDate) : undefined} setDate={(date) => editAttrs({ startDate: date?.toISOString() })} />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-label text-muted">End</span>
                <DateTimePicker label="End" date={draft.attributes.endDate ? new Date(draft.attributes.endDate) : undefined} setDate={(date) => editAttrs({ endDate: date?.toISOString() })} />
              </div>
            </div>
            <label className="flex cursor-pointer items-center gap-2.5 border border-rule px-3 py-2.5 text-small">
              <input type="checkbox" className="h-4 w-4 accent-action" checked={draft.attributes.impact || false} onChange={(e) => editAttrs({ impact: e.target.checked })} />
              Users are affected by this event
            </label>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="event-sheet-informed" className="text-label text-muted">Informed</label>
              <ChipInput id="event-sheet-informed" values={draft.attributes.stakeHolders ?? []} onChange={(stakeHolders) => editAttrs({ stakeHolders })} placeholder="Name or team, then Enter" />
            </div>
            <Field label="Description">
              <textarea rows={5} className="input h-auto py-2" value={draft.attributes.message} onChange={(e) => editAttrs({ message: e.target.value })} />
            </Field>
            <Field label="Pull request URL">
              <input type="url" className="input" placeholder="https://github.com/org/repo/pull/123" value={draft.links?.pullRequestLink || ''} onChange={(e) => editLinks({ pullRequestLink: e.target.value })} />
            </Field>
            <Field label="Ticket">
              <input type="text" className="input" placeholder="PROJ-1234 or URL" value={draft.links?.ticket || ''} onChange={(e) => editLinks({ ticket: e.target.value })} />
            </Field>
          </>
        )}

        {tab === 'details' && !draft && (
          <>
            <Section title="When">
              <div className="grid grid-cols-3 border border-rule">
                <When label="Start" date={start} fallback="—" />
                <When label={running && end && end > now ? 'Planned end' : 'End'} date={end} reference={start} fallback={running ? 'ongoing' : '—'} />
                <div className="flex flex-col gap-0.5 px-3 py-2.5">
                  <span className="text-[11px] text-muted">Duration</span>
                  <span className="font-mono text-sm">{duration}</span>
                </div>
              </div>
            </Section>

            <Section title="Description">
              <p className={cn('whitespace-pre-wrap text-body [overflow-wrap:anywhere]', !attrs.message && 'text-muted')}>{attrs.message || 'No description.'}</p>
            </Section>

            {mode === 'drawer' && (
              <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="btn-secondary h-8 self-start font-semibold">
                {more ? 'Less' : 'More · links, crew, dependents'}
                <ChevronDown aria-hidden="true" className={cn('h-3 w-3 transition-transform', more && 'rotate-180')} strokeWidth={2.4} />
              </button>
            )}

            {more && (
              <>
                <Section title="Links"><EventLinkCards event={event} /></Section>
                <Section title="Crew">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={attrs.owner} className="h-[30px] w-[30px] text-[11px]" />
                    <span className="flex min-w-0 flex-col"><span className="truncate text-body-strong">{attrs.owner || 'Unassigned'}</span><span className="text-caption text-muted">Owner</span></span>
                  </div>
                  {!!attrs.stakeHolders?.length && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-caption text-muted">Informed</span>
                      {attrs.stakeHolders.map((name) => <span key={name} className="bg-raised px-2 py-0.5 text-xs text-ink-2">{name}</span>)}
                    </div>
                  )}
                </Section>
                {dependents.length > 0 && (
                  <Section title={`Services that depend on ${attrs.service}`}>
                    <div className="flex flex-wrap gap-1.5">
                      {dependents.map((name) => (
                        <Link key={name} to={`/catalog/${encodeURIComponent(name)}`} className="border border-rule px-2 py-1 text-xs font-medium hover:bg-raised">{name}</Link>
                      ))}
                    </div>
                    <Link to={`/catalog/dependencies?service=${encodeURIComponent(attrs.service)}`} className="self-start text-xs font-medium text-ink-2 underline underline-offset-2 hover:text-ink">See the full impact</Link>
                  </Section>
                )}
              </>
            )}
          </>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-rule px-5 py-3">
        {draft ? (
          <>
            <button type="button" className="btn-primary" disabled={busy || !draft.title.trim() || !draft.attributes.service.trim()} onClick={() => update.mutate({ next: draft, message: 'Event updated' })}>{update.isPending ? 'Saving' : 'Save changes'}</button>
            <button type="button" className="btn-secondary" onClick={() => setDraft(null)}>Cancel</button>
          </>
        ) : (
          <>
            {canEdit && resolvable && <button type="button" className="btn-primary" disabled={busy} onClick={() => patch({ status: RESOLVE[type].status }, 'Status updated')}>{RESOLVE[type].label}</button>}
            {canEdit && !approved && <button type="button" className={family === 'plan' ? 'btn-primary' : 'btn-secondary'} disabled={busy} onClick={() => setPrompt('approve')}>Approve</button>}
            {canEdit && <button type="button" className="btn-secondary" disabled={busy} onClick={() => { setTab('details'); setDraft(event) }}>Edit</button>}
            {canLock && canReadLocks && attrs.service && attrs.environment && (
              <button
                type="button"
                className="btn-secondary w-control-md px-0"
                disabled={busy || locksLoading}
                aria-label={lock ? `Unlock ${attrs.service}` : `Lock ${attrs.service}`}
                title={lock ? `Locked by ${lock.who}. Unlock` : 'Lock the service'}
                onClick={() => setPrompt(lock ? 'unlock' : 'lock')}
              >
                {lock ? <Unlock aria-hidden="true" className="h-4 w-4" /> : <Lock aria-hidden="true" className="h-4 w-4" />}
              </button>
            )}
            {canEdit && id && (
              <button type="button" className={cn('btn-ghost w-control-md px-0 text-critical', mode === 'page' && 'ml-auto')} disabled={busy} aria-label="Delete the event" title="Delete" onClick={() => setPrompt('delete')}>
                <Trash2 aria-hidden="true" className="h-4 w-4" />
              </button>
            )}
            {mode === 'drawer' && id && (
              <Link to={`/events/${id}`} className="btn-ghost ml-auto w-control-md px-0" aria-label="Open the full page" title="Full page"><Maximize2 aria-hidden="true" className="h-4 w-4" /></Link>
            )}
          </>
        )}
      </div>

      {prompt === 'delete' && (
        <ConfirmDialog title="Delete event" action="Delete" onConfirm={() => { setPrompt(null); remove.mutate() }} onClose={() => setPrompt(null)}>
          {event.title} will be gone from the timeline, the calendar and the insights.{!!id && (lock?.eventId || lock?.event_id) === id && ` ${attrs.service} will be unlocked.`}
        </ConfirmDialog>
      )}
      {prompt && prompt !== 'delete' && (
        <NameDialog
          title={prompt === 'approve' ? 'Approve event' : prompt === 'lock' ? 'Lock service' : 'Unlock service'}
          description={prompt === 'approve' ? event.title : `${attrs.service} · ${attrs.environment}`}
          action={prompt === 'approve' ? 'Approve' : prompt === 'lock' ? 'Lock' : 'Unlock'}
          onConfirm={confirmName}
          onClose={() => setPrompt(null)}
        />
      )}
      {frozen && (
        <NameDialog title="Freeze in force" description={frozen.reason} action="Start anyway" label="Justification" placeholder="Why it cannot wait" onConfirm={(justification) => { update.mutate({ next: frozen.next, message: frozen.message, justification }); setFrozen(null) }} onClose={() => setFrozen(null)} />
      )}
      {toast && <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />}
    </div>
  )
}
