import { useRef, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { useCan, useMyName } from '@/contexts/auth'
import { useFreezes } from '@/hooks/useFreezes'
import { eventsApi } from '@/lib/api'
import { convertEventForAPI } from '@/lib/apiConverters'
import { getEnvVisual, getPriorityVisual, getStatusVisual, getTypeVisual } from '@/lib/badgeVisuals'
import { apiErrorMessage, needsJustification } from '@/lib/errors'
import { getEnvironmentLabel, getEventTypeLabel, getStatusLabel } from '@/lib/eventUtils'
import { formatDuration } from '@/lib/events'
import { covers, overlaps, periodIn, strictFirst } from '@/lib/freezes'
import { catalogListQuery } from '@/lib/queries'
import { MAX_OCCURRENCES, occurrences } from '@/lib/recurrence'
import { Environment, EventType, Priority, Status, type CreateEventRequest, type EventAttributes } from '@/types/api'
import { CheckRow } from '../admin/adminUi'
import { ChipInput } from '../admin/ChipInput'
import { ChipField, Field, FieldGrid, FormSection, FormShell, SelectField, TextArea, TextField, type FormPlace } from '../form/Form'
import { DateTimePicker } from '../ui/date-time-picker'
import NameDialog from './NameDialog'

interface EventFormProps extends FormPlace {
  icon: ReactNode
  title: string
  subtitle: string
  submitLabel: string
  /** Page shown after a creation, or a cancellation, outside the drawer. */
  home: string
  defaults: Pick<EventAttributes, 'type' | 'priority' | 'status'>
  statuses: Status[]
  placeholder: string
  /** An event of any type, planned and repeated. Drifts and robot runs are recorded as they come. */
  full?: boolean
}

const TYPES = [EventType.DEPLOYMENT, EventType.OPERATION, EventType.DRIFT, EventType.INCIDENT, EventType.RPA_USAGE]
const ENVIRONMENTS = [Environment.PRODUCTION, Environment.PREPRODUCTION, Environment.UAT, Environment.RECETTE, Environment.TNR, Environment.INTEGRATION, Environment.DEVELOPMENT, Environment.MCO]
const PRIORITIES = { [Priority.P1]: 'P1 · Critical', [Priority.P2]: 'P2 · High', [Priority.P3]: 'P3 · Medium', [Priority.P4]: 'P4 · Low', [Priority.P5]: 'P5 · Minimal' }
const HOUR = 3_600_000
const DURATIONS = [0.25, 0.5, 1, 2, 4, 24]

// Changes are planned, the rest is observed.
const firstStatus = (type: EventType) => (type === EventType.DEPLOYMENT || type === EventType.OPERATION ? Status.PLANNED : type === EventType.RPA_USAGE ? Status.START : Status.OPEN)

/** Creates an event, a drift or a robot run. */
export default function EventForm({ asPanel, onClose, onSuccess, icon, title, subtitle, submitLabel, home, defaults, statuses, placeholder, full }: EventFormProps) {
  const me = useMyName()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: catalog } = useQuery({ ...catalogListQuery, enabled: useCan('catalog:read') })
  const { data: freezes = [] } = useFreezes()

  const [draft, setDraft] = useState<CreateEventRequest>(() => {
    const now = Date.now()
    const ends = full || defaults.type === EventType.RPA_USAGE
    return {
      title: '',
      attributes: { message: '', source: 'tracker', service: '', environment: Environment.PRODUCTION, impact: false, owner: me, startDate: new Date(now).toISOString(), endDate: ends ? new Date(now + HOUR).toISOString() : undefined, ...defaults },
      links: {},
    }
  })
  const [statusChosen, setStatusChosen] = useState(false)
  const [repeat, setRepeat] = useState<{ weeks: number; until: string } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  // Occurrences already saved, so that trying again does not double them.
  const saved = useRef(new Set<string>())

  const a = draft.attributes
  const edit = (changes: Partial<EventAttributes>) => setDraft((d) => ({ ...d, attributes: { ...d.attributes, ...changes } }))
  const start = a.startDate ? new Date(a.startDate) : undefined
  const end = a.endDate ? new Date(a.endDate) : undefined
  const isChange = a.type === EventType.DEPLOYMENT || a.type === EventType.OPERATION
  const freeze = isChange ? freezes.filter((f) => covers(f, a.service, a.environment) && overlaps(f, start ?? new Date(), end)).sort(strictFirst)[0] : undefined
  const dependents = catalog?.catalogs.find((c) => c.name === a.service)?.dependenciesOut ?? []

  const create = useMutation({
    mutationFn: async ({ requests, justification }: { requests: CreateEventRequest[]; justification?: string }) => {
      for (const request of requests) {
        const key = request.attributes.startDate ?? ''
        if (requests.length > 1 && saved.current.has(key)) continue
        await eventsApi.create({ ...convertEventForAPI(request), freeze_justification: justification })
        saved.current.add(key)
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['events'] })
      if (asPanel) onSuccess?.()
      else navigate(home)
    },
  })

  const submit = () => {
    if (start && end && end < start) return setProblem('The end is before the start')
    let requests = [draft]
    if (repeat) {
      const dates = start ? occurrences(start, end, repeat.weeks, repeat.until) : []
      if (dates.length === 0) return setProblem('The repetition ends before the event starts')
      if (dates.length > MAX_OCCURRENCES) return setProblem(`More than ${MAX_OCCURRENCES} events: choose an earlier end`)
      requests = dates.map((date) => ({ ...draft, title: `${draft.title} (${date.start.toLocaleDateString('en-GB')})`, attributes: { ...a, startDate: date.start.toISOString(), endDate: date.end?.toISOString() } }))
    }
    setProblem(null)
    create.mutate({ requests })
  }

  const frozen = create.isError && needsJustification(create.error)
  const failure = create.isError && !frozen ? apiErrorMessage(create.error, 'The event could not be created') : null
  const sent = create.variables?.requests ?? []
  const progress = failure && sent.length > 1 ? `${sent.filter((r) => saved.current.has(r.attributes.startDate ?? '')).length} of ${sent.length} events created. ` : ''

  return (
    <>
    <FormShell asPanel={asPanel} icon={icon} title={title} subtitle={subtitle} submitLabel={create.isPending ? 'Creating' : submitLabel} pending={create.isPending} error={problem ?? (failure && progress + failure)} onSubmit={submit} onCancel={() => (asPanel ? onClose?.() : navigate(home))}>
      {freeze && (
        <p role="status" className="border border-current bg-status-run-wash px-3 py-2 text-small text-status-run">
          {freeze.strict ? 'Strict freeze' : 'Freeze'} during this event: {freeze.title}, until {periodIn(freeze, start ?? new Date(), end)!.end.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.{freeze.strict && ' Starting it will need a justification.'}
        </p>
      )}

      <FormSection title="What">
        <TextField label="Title" required autoFocus placeholder={placeholder} value={draft.title} onChange={(value) => setDraft({ ...draft, title: value })} />
        {full && <ChipField label="Type" options={TYPES.map((value) => ({ value, label: getEventTypeLabel(value), visual: getTypeVisual(value) }))} value={a.type} onChange={(type) => edit({ type, status: statusChosen ? a.status : firstStatus(type) })} />}
        <FieldGrid>
          <TextField label="Service" required placeholder="Pick or type a service" suggestions={catalog?.catalogs.map((c) => c.name).sort() ?? []} hint={dependents.length ? `Services that depend on it: ${dependents.join(', ')}` : undefined} value={a.service} onChange={(service) => edit({ service })} />
          <TextField label="Owner" required placeholder="john.doe, team-platform" value={a.owner} onChange={(owner) => edit({ owner })} />
        </FieldGrid>
        <ChipField label="Environment" options={ENVIRONMENTS.map((value) => ({ value, label: getEnvironmentLabel(value) ?? value, visual: getEnvVisual(value) }))} value={a.environment!} onChange={(environment) => edit({ environment })} />
        <ChipField label="Status" options={statuses.map((value) => ({ value, label: getStatusLabel(value), visual: getStatusVisual(value) }))} value={a.status} onChange={(status) => { setStatusChosen(true); edit({ status }) }} />
        <ChipField label="Priority" options={Object.values(Priority).map((value) => ({ value, label: PRIORITIES[value], visual: getPriorityVisual(value) }))} value={a.priority} onChange={(priority) => edit({ priority })} />
        <CheckRow id="event-impact" label="Users are affected" checked={!!a.impact} onChange={(impact) => edit({ impact })} />
        <Field label="Informed" hint="People or teams to keep posted.">{(id) => <ChipInput id={id} values={a.stakeHolders ?? []} onChange={(stakeHolders) => edit({ stakeHolders })} placeholder="Name or team, then Enter" />}</Field>
        <TextArea label="Description" required rows={4} value={a.message} onChange={(message) => edit({ message })} />
      </FormSection>

      <FormSection title="When">
        <FieldGrid>
          <div className="flex flex-col gap-1.5"><span className="text-label text-muted">Start</span><DateTimePicker label="Start" date={start} setDate={(date) => edit({ startDate: date?.toISOString(), endDate: date && start && end ? new Date(date.getTime() + end.getTime() - start.getTime()).toISOString() : a.endDate })} /></div>
          <div className="flex flex-col gap-1.5"><span className="text-label text-muted">End{start && end && end > start && ` · ${formatDuration(end.getTime() - start.getTime())}`}</span><DateTimePicker label="End" date={end} setDate={(date) => edit({ endDate: date?.toISOString() })} /></div>
        </FieldGrid>
        {full && (
          <>
            <div role="group" aria-label="Duration" className="flex flex-wrap gap-1.5">
              {DURATIONS.map((hours) => <button key={hours} type="button" className="btn-secondary h-control-sm text-xs" onClick={() => { const from = start ?? new Date(); edit({ startDate: from.toISOString(), endDate: new Date(from.getTime() + hours * HOUR).toISOString() }) }}>{formatDuration(hours * HOUR)}</button>)}
            </div>
            <CheckRow id="event-repeat" label="Repeat" checked={!!repeat} onChange={(on) => setRepeat(on ? { weeks: 1, until: '' } : null)} />
            {repeat && (
              <FieldGrid>
                <SelectField label="Frequency" value={String(repeat.weeks)} onChange={(weeks) => setRepeat({ ...repeat, weeks: Number(weeks) })}>
                  <option value="1">Every week</option><option value="2">Every 2 weeks</option><option value="4">Every 4 weeks</option>
                </SelectField>
                <TextField label="Last day" type="date" required value={repeat.until} onChange={(until) => setRepeat({ ...repeat, until })} />
              </FieldGrid>
            )}
          </>
        )}
      </FormSection>

      <FormSection title="Links">
        <FieldGrid>
          <TextField label="Ticket" placeholder="PROJ-1234 or URL" value={draft.links?.ticket} onChange={(ticket) => setDraft({ ...draft, links: { ...draft.links, ticket } })} />
          <TextField label="Pull request" type="url" placeholder="https://github.com/org/repo/pull/123" value={draft.links?.pullRequestLink} onChange={(pullRequestLink) => setDraft({ ...draft, links: { ...draft.links, pullRequestLink } })} />
        </FieldGrid>
      </FormSection>

    </FormShell>
    {/* Outside the form: a submit in the dialog would bubble up to it through the portal. */}
    {frozen && (
        <NameDialog title="Freeze in force" description={apiErrorMessage(create.error, '')} action="Start anyway" label="Justification" placeholder="Why it cannot wait" onConfirm={(justification) => create.mutate({ ...create.variables, justification })} onClose={() => create.reset()} />
    )}
    </>
  )
}
