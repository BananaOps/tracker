import { useState, type FormEvent, type ReactNode } from 'react'
import NameDialog from '../components/event/NameDialog'
import { useFreezes } from '../hooks/useFreezes'
import { covers, overlaps, strictFirst } from '../lib/freezes'
import { useMyName } from '../contexts/auth'
import { apiErrorMessage, needsJustification } from '../lib/errors'
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import { eventsApi } from '../lib/api'
import { catalogListQuery } from '../lib/queries'
import { useNavigate } from 'react-router-dom'
import { EventType, Priority, Status, Environment } from '../types/api'
import type { CreateEventRequest } from '../types/api'
import { convertEventForAPI, type ApiEventRequest } from '../lib/apiConverters'
import Toast from '../components/Toast'
import ServiceAutocomplete from '../components/ServiceAutocomplete'
import { AlertCircle, FileText, Clock, Link2, Search, Plus, Github, Ticket, Repeat } from 'lucide-react'
import { DateTimePicker } from '../components/ui/date-time-picker'
import FormPanel from '../components/FormPanel'
import ChipSelect, { type ChipOption } from '../components/ChipSelect'
import { getEnvVisual, getStatusVisual, getPriorityVisual, getTypeVisual } from '../lib/badgeVisuals'
import { getEnvironmentLabel, getStatusLabel, getEventTypeLabel } from '../lib/eventUtils'

interface CreateEventProps {
  asPanel?: boolean
  onClose?: () => void
  onSuccess?: () => void
}

export default function CreateEvent({ asPanel = false, onClose, onSuccess }: CreateEventProps = {}) {
  const me = useMyName()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [showToast, setShowToast] = useState(false)

  const { data: catalogData, isLoading: catalogLoading } = useQuery({
    ...catalogListQuery,
  })

  const catalogServices = catalogData?.catalogs.map((c) => c.name).sort() || []

  const [isRecurring, setIsRecurring] = useState(false)
  const [recurrenceFrequency, setRecurrenceFrequency] = useState<'1week' | '2weeks' | '4weeks'>('1week')
  const [recurrenceEndDate, setRecurrenceEndDate] = useState('')

  const now = new Date()
  const oneHourLater = new Date(now.getTime() + 60 * 60 * 1000)
  const defaultStartDate = now.toISOString()
  const defaultEndDate = oneHourLater.toISOString()

  const [formData, setFormData] = useState<CreateEventRequest>({
    title: '',
    attributes: {
      message: '',
      source: 'tracker',
      type: EventType.DEPLOYMENT,
      priority: Priority.P3,
      service: '',
      status: Status.OPEN,
      environment: Environment.PRODUCTION,
      owner: me,
      startDate: defaultStartDate,
      endDate: defaultEndDate,
    },
    links: {},
  })

  // Find downstream dependencies for the selected service
  const selectedCatalog = catalogData?.catalogs.find((c) => c.name === formData.attributes.service)
  const downstreamServices: string[] = selectedCatalog?.dependenciesOut || []

  const createMutation = useMutation({
    mutationFn: eventsApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] })
      if (asPanel) {
        onSuccess?.()
        return
      }
      setShowToast(true)
      setTimeout(() => { navigate(-1) }, 2000)
    },
    onError: (error) => {
      console.error('Error creating event:', error)
    },
  })

  // A freeze during the event: planning is free, starting may need a justification.
  const { data: freezes = [] } = useFreezes()
  const { type, service, environment, startDate, endDate } = formData.attributes
  const from = startDate ? new Date(startDate) : new Date()
  const freeze = type === EventType.DEPLOYMENT || type === EventType.OPERATION
    ? freezes.filter((f) => covers(f, service, environment) && overlaps(f, from, endDate ? new Date(endDate) : from)).sort(strictFirst)[0]
    : undefined
  const frozen = createMutation.isError && needsJustification(createMutation.error)
  const freezeNotice = (
    <>
      {freeze && (
        <p role="status" className="mb-4 border border-current bg-status-run-wash px-3 py-2 text-small text-status-run">
          {freeze.strict ? 'Strict freeze' : 'Freeze'} during this event: {freeze.title}, until {new Date(freeze.endsAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.{freeze.strict && ' Starting it will need a justification.'}
        </p>
      )}
      {frozen && createMutation.variables && (
        <NameDialog title="Freeze in force" description={getErrorMessage()} action="Start anyway" label="Justification" placeholder="Why it cannot wait" onConfirm={(freeze_justification) => createMutation.mutate({ ...createMutation.variables, freeze_justification })} onClose={() => createMutation.reset()} />
      )}
    </>
  )

  function getErrorMessage() {
    if (!createMutation.isError) return ''
    const errorMessage = apiErrorMessage(createMutation.error, 'Unknown error')
    // The message names what holds the lock.
    if (errorMessage.startsWith('cannot create event: ')) return `Cannot${errorMessage.slice('cannot'.length)}`
    return `Error creating event: ${errorMessage}`
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setShowToast(false)

    let startDateISO = undefined
    let endDateISO = undefined
    if (formData.attributes.startDate) {
      startDateISO = new Date(formData.attributes.startDate).toISOString()
    }
    if (formData.attributes.endDate) {
      endDateISO = new Date(formData.attributes.endDate).toISOString()
    }

    const eventData = {
      ...formData,
      attributes: {
        ...formData.attributes,
        source: 'tracker',
        startDate: startDateISO,
        endDate: endDateISO,
      },
    }

    if (isRecurring && recurrenceEndDate && startDateISO) {
      const events: ApiEventRequest[] = []
      const startDate = new Date(formData.attributes.startDate!)
      const endDate = new Date(formData.attributes.endDate!)
      const recurrenceEnd = new Date(recurrenceEndDate)
      const intervalDays = recurrenceFrequency === '1week' ? 7 : recurrenceFrequency === '2weeks' ? 14 : 28
      let currentStart = new Date(startDate)
      let currentEnd = new Date(endDate)

      while (currentStart <= recurrenceEnd) {
        const recurringEvent = {
          ...eventData,
          title: `${formData.title} (${currentStart.toLocaleDateString()})`,
          attributes: {
            ...eventData.attributes,
            startDate: currentStart.toISOString(),
            endDate: currentEnd.toISOString(),
          },
        }
        events.push(convertEventForAPI(recurringEvent))
        currentStart = new Date(currentStart.getTime() + intervalDays * 24 * 60 * 60 * 1000)
        currentEnd = new Date(currentEnd.getTime() + intervalDays * 24 * 60 * 60 * 1000)
      }

      try {
        for (const event of events) {
          await eventsApi.create(event)
        }
        queryClient.invalidateQueries({ queryKey: ['events'] })
        if (asPanel) {
          onSuccess?.()
          return
        }
        setShowToast(true)
        setTimeout(() => { navigate(-1) }, 2000)
      } catch (error) {
        console.error('Error creating recurring events:', error)
      }
    } else {
      const apiData = convertEventForAPI(eventData)
      createMutation.mutate(apiData)
    }
  }


  const inputCls = 'input h-auto min-h-control-md py-2'
  const labelCls = 'mb-1.5 block text-label'

  const SectionHeader = ({ icon, title, color }: { icon: ReactNode; title: string; color?: string }) => (
    <div className="flex items-center gap-2.5 mb-4">
      <span style={{ color: color || 'var(--ink)' }}>{icon}</span>
      <h3 className="text-display-sm">{title}</h3>
    </div>
  )

  // ── Badge-style option sets for the Information section ──────────────────────
  const typeOptions: ChipOption<EventType>[] = [
    EventType.DEPLOYMENT, EventType.OPERATION, EventType.DRIFT, EventType.INCIDENT, EventType.RPA_USAGE,
  ].map((v) => ({ value: v, label: getEventTypeLabel(v), visual: getTypeVisual(v) }))

  const envOptions: ChipOption<Environment>[] = [
    Environment.PRODUCTION, Environment.PREPRODUCTION, Environment.UAT, Environment.INTEGRATION, Environment.DEVELOPMENT,
  ].map((v) => ({ value: v, label: getEnvironmentLabel(v) ?? String(v), visual: getEnvVisual(v) }))

  const priorityOptions: ChipOption<Priority>[] = [
    { value: Priority.P1, label: 'P1 · Critical' },
    { value: Priority.P2, label: 'P2 · High' },
    { value: Priority.P3, label: 'P3 · Medium' },
    { value: Priority.P4, label: 'P4 · Low' },
    { value: Priority.P5, label: 'P5 · Very Low' },
  ].map((o) => ({ ...o, visual: getPriorityVisual(o.value) }))

  const statusOptions: ChipOption<Status>[] = [
    Status.OPEN, Status.PLANNED, Status.WAITING_APPROVAL, Status.IN_PROGRESS,
    Status.SUCCESS, Status.DONE, Status.FAILURE, Status.WARNING, Status.CLOSE,
  ].map((v) => {
    const vis = getStatusVisual(v)
    return { value: v, label: getStatusLabel(v), visual: vis }
  })

  const impactOptions: ChipOption<'no' | 'yes'>[] = [
    { value: 'no', label: 'No Impact', visual: { bg: 'var(--status-ok-wash)', text: 'var(--status-ok)', border: 'var(--status-ok)' } },
    { value: 'yes', label: 'Impact', visual: { bg: 'var(--status-fail-wash)', text: 'var(--status-fail)', border: 'var(--status-fail)' }, icon: <i className="fa-solid fa-meteor text-[10px]" /> },
  ]

  // ── Scheduling helpers (quick presets + duration shortcuts) ──────────────────
  const startMs = formData.attributes.startDate ? new Date(formData.attributes.startDate).getTime() : undefined
  const endMs = formData.attributes.endDate ? new Date(formData.attributes.endDate).getTime() : undefined
  const durationMin = startMs !== undefined && endMs !== undefined && endMs > startMs
    ? Math.round((endMs - startMs) / 60000)
    : undefined

  const formatDuration = (min: number) => {
    const d = Math.floor(min / 1440)
    const h = Math.floor((min % 1440) / 60)
    const m = min % 60
    return [d ? `${d}d` : '', h ? `${h}h` : '', m ? `${m}m` : ''].filter(Boolean).join(' ') || '0m'
  }

  const setStartDate = (date?: Date) => {
    const newStart = date?.toISOString()
    const end = formData.attributes.endDate
    const endDate = end ? new Date(end) : undefined
    setFormData({ ...formData, attributes: { ...formData.attributes, startDate: newStart, endDate: (endDate && date && date > endDate) ? newStart : end } })
  }

  const setEndDate = (date?: Date) => {
    setFormData({ ...formData, attributes: { ...formData.attributes, endDate: date?.toISOString() } })
  }

  const applyDuration = (minutes: number) => {
    const base = startMs !== undefined ? startMs : Date.now()
    const startISO = formData.attributes.startDate ?? new Date(base).toISOString()
    const endISO = new Date(base + minutes * 60000).toISOString()
    setFormData({ ...formData, attributes: { ...formData.attributes, startDate: startISO, endDate: endISO } })
  }

  const durations = [
    { label: '15m', min: 15 },
    { label: '30m', min: 30 },
    { label: '1h', min: 60 },
    { label: '2h', min: 120 },
    { label: '4h', min: 240 },
    { label: '1d', min: 1440 },
  ]

  const miniChipCls = "px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-all duration-150 hover:-translate-y-px active:scale-95"
  const neutralChip = {
    background: 'var(--raised)',
    color: 'var(--ink-2)',
    borderColor: 'var(--raised)',
  }
  const durActive = {
    background: 'var(--selected)',
    color: 'var(--ink)',
    borderColor: 'var(--rule-strong)',
  }

  const gridWrap = asPanel ? 'space-y-4' : 'grid grid-cols-1 md:grid-cols-12 gap-4'
  const leftCol = asPanel ? 'space-y-4' : 'md:col-span-8 space-y-4'
  const rightCol = asPanel ? 'space-y-4' : 'md:col-span-4 space-y-4'

  const body = (
    <div className={gridWrap}>

      {/* ── Left Column: Core Info ── */}
      <div className={leftCol}>

              {/* Section: Event Information */}
              <section className="p-5 rounded-xl" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
                <SectionHeader icon={<FileText className="w-5 h-5" />} title="Event Information" />
                <div className="space-y-6">
                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Event Title <span style={{ color: 'var(--status-fail)' }}>*</span></label>
                    <input type="text" required value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      placeholder="e.g.: Deploy Cluster-K8S-Production-V2"
                      className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Event Type</label>
                    <ChipSelect
                      ariaLabel="Event Type"
                      options={typeOptions}
                      value={formData.attributes.type as EventType}
                      onChange={(type) => setFormData({ ...formData, attributes: { ...formData.attributes, type } })}
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Environment</label>
                      <ChipSelect
                        ariaLabel="Environment"
                        options={envOptions}
                        value={formData.attributes.environment as Environment}
                        onChange={(environment) => setFormData({ ...formData, attributes: { ...formData.attributes, environment } })}
                      />
                    </div>
                    <div>
                      <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Priority</label>
                      <ChipSelect
                        ariaLabel="Priority"
                        options={priorityOptions}
                        value={formData.attributes.priority as Priority}
                        onChange={(priority) => setFormData({ ...formData, attributes: { ...formData.attributes, priority } })}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Initial Status</label>
                    <ChipSelect
                      ariaLabel="Initial Status"
                      options={statusOptions}
                      value={formData.attributes.status as Status}
                      onChange={(status) => setFormData({ ...formData, attributes: { ...formData.attributes, status } })}
                    />
                  </div>
                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Impact</label>
                    <ChipSelect
                      ariaLabel="Impact"
                      options={impactOptions}
                      value={formData.attributes.impact ? 'yes' : 'no'}
                      onChange={(v) => setFormData({ ...formData, attributes: { ...formData.attributes, impact: v === 'yes' } })}
                    />
                  </div>
                </div>
              </section>

              {/* Section: Technical Details */}
              <section className="p-5 rounded-xl overflow-visible relative z-10" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
                <SectionHeader icon={<Search className="w-5 h-5" />} title="Technical Details" />
                <div className="space-y-6">
                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Message / Description <span style={{ color: 'var(--status-fail)' }}>*</span></label>
                    <textarea required rows={4} value={formData.attributes.message}
                      onChange={(e) => setFormData({ ...formData, attributes: { ...formData.attributes, message: e.target.value } })}
                      placeholder="Describe the details of the intervention or observed symptoms..."
                      className={inputCls + ' resize-none'} />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="relative z-10">
                      <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Impacted Service <span style={{ color: 'var(--status-fail)' }}>*</span></label>
                      <ServiceAutocomplete
                        id="service"
                        value={formData.attributes.service}
                        onChange={(value) => setFormData({ ...formData, attributes: { ...formData.attributes, service: value } })}
                        services={catalogServices}
                        loading={catalogLoading}
                        required
                        placeholder="Search for a service..."
                      />
                    </div>
                    <div>
                      <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Owner <span style={{ color: 'var(--status-fail)' }}>*</span></label>
                      <input type="text" required value={formData.attributes.owner || ''}
                        onChange={(e) => setFormData({ ...formData, attributes: { ...formData.attributes, owner: e.target.value } })}
                        placeholder="ex: john.doe, team-platform"
                        className={inputCls} />
                    </div>
                  </div>
                </div>
              </section>

              {/* Section: Scheduling */}
              <section className="p-5 rounded-xl" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
                <SectionHeader icon={<Clock className="w-5 h-5" />} title="Scheduling" />
                <div className="space-y-5">

                  {/* Start + quick presets */}
                  <div>
                    <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                      <label className={labelCls + ' mb-0'} style={{ color: 'var(--ink-2)' }}>Start</label>
                      <div className="flex flex-wrap gap-1.5">
                        <button type="button" className={miniChipCls} style={neutralChip}
                          onClick={() => setStartDate(new Date())}>Now</button>
                        <button type="button" className={miniChipCls} style={neutralChip}
                          onClick={() => setStartDate(new Date(Date.now() + 60 * 60 * 1000))}>+1h</button>
                        <button type="button" className={miniChipCls} style={neutralChip}
                          onClick={() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); setStartDate(d) }}>Tomorrow 9:00</button>
                      </div>
                    </div>
                    <DateTimePicker
                      date={formData.attributes.startDate ? new Date(formData.attributes.startDate) : undefined}
                      setDate={setStartDate}
                      label="Select start date"
                    />
                  </div>

                  {/* Duration shortcuts */}
                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Duration</label>
                    <div className="flex flex-wrap gap-2">
                      {durations.map((d) => {
                        const active = durationMin === d.min
                        return (
                          <button key={d.min} type="button" onClick={() => applyDuration(d.min)}
                            className={miniChipCls + ' tabular-nums'}
                            style={active ? durActive : neutralChip}>
                            {d.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Estimated end + computed duration */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className={labelCls + ' mb-0'} style={{ color: 'var(--ink-2)' }}>Estimated End</label>
                      {durationMin !== undefined && (
                        <span className="text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md"
                          style={{ background: 'var(--selected)', color: 'var(--ink)' }}>
                          {formatDuration(durationMin)}
                        </span>
                      )}
                    </div>
                    <DateTimePicker
                      date={formData.attributes.endDate ? new Date(formData.attributes.endDate) : undefined}
                      setDate={setEndDate}
                      label="Select end date"
                    />
                  </div>
                </div>
              </section>

              {/* Section: Resources */}
              <section className="p-5 rounded-xl" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
                <SectionHeader icon={<Link2 className="w-5 h-5" />} title="Resources" />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Ticket Jira</label>
                    <div className="relative">
                      <Ticket className="absolute left-3 top-3 w-4 h-4" style={{ color: 'var(--ink-2)' }} />
                      <input type="url" value={formData.links?.ticket || ''}
                        onChange={(e) => setFormData({ ...formData, links: { ...formData.links, ticket: e.target.value } })}
                        placeholder="ex: https://jira.company.com/TRK-1234"
                        className={inputCls + ' pl-10'} />
                    </div>
                  </div>
                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>GitHub PR</label>
                    <div className="relative">
                      <Github className="absolute left-3 top-3 w-4 h-4" style={{ color: 'var(--ink-2)' }} />
                      <input type="url" value={formData.links?.pullRequestLink || ''}
                        onChange={(e) => setFormData({ ...formData, links: { ...formData.links, pullRequestLink: e.target.value } })}
                        placeholder="ex: https://github.com/org/repo/pull/452"
                        className={inputCls + ' pl-10'} />
                    </div>
                  </div>
                </div>
              </section>
            </div>

            {/* ── Right Column: Planning ── */}
            <div className={rightCol}>

              {/* Section: Recurrence Widget */}
              <section className="p-5 rounded-xl overflow-hidden relative" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
                <div className="flex flex-col items-center text-center py-2">
                  <Repeat className="w-10 h-10 mb-4" style={{ color: isRecurring ? 'var(--ink)' : 'var(--status-ok)' }} />
                  <h4 className="font-bold mb-4">Recurrence</h4>
                  <label className="inline-flex items-center cursor-pointer">
                    <input type="checkbox" checked={isRecurring} onChange={(e) => setIsRecurring(e.target.checked)} className="sr-only peer" />
                    <div className="relative w-14 h-7 rounded-full peer transition-colors"
                      style={{ background: isRecurring ? 'var(--ink)' : 'var(--selected)' }}>
                      <div className="absolute top-0.5 left-[4px] bg-surface rounded-full h-6 w-6 transition-transform"
                        style={{ transform: isRecurring ? 'translateX(100%)' : 'translateX(0)' }} />
                    </div>
                    <span className="ms-3 text-sm font-medium" style={{ color: 'var(--ink-2)' }}>Enable</span>
                  </label>
                  {isRecurring && (
                    <div className="w-full space-y-4 mt-6 text-left">
                      <div>
                        <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Frequency</label>
                        <select value={recurrenceFrequency} onChange={(e) => setRecurrenceFrequency(e.target.value as typeof recurrenceFrequency)}
                          className={inputCls + ' appearance-none'} required={isRecurring}>
                          <option value="1week">Every week</option>
                          <option value="2weeks">Every 2 weeks</option>
                          <option value="4weeks">Every 4 weeks</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelCls} style={{ color: 'var(--ink-2)' }}>End Date</label>
                        <input type="date" value={recurrenceEndDate} onChange={(e) => setRecurrenceEndDate(e.target.value)}
                          required={isRecurring} min={formData.attributes.startDate?.slice(0, 10)}
                          className={inputCls} />
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Section: Downstream Impact */}
              {formData.attributes.service && (
                <section className="p-6 rounded-xl" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
                  <div className="flex items-center gap-2 mb-4">
                    <i className="fa-solid fa-diagram-project text-sm" style={{ color: 'var(--status-fail)' }} />
                    <h4 className="text-label" style={{ color: 'var(--ink-2)' }}>Downstream Services</h4>
                  </div>
                  {downstreamServices.length > 0 ? (
                    <ul className="space-y-2">
                      {downstreamServices.map((svc) => (
                        <li key={svc} className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm"
                          style={{ background: 'var(--raised)' }}>
                          <div className="w-2 h-2 rounded-full" style={{ background: 'var(--status-fail)' }} />
                          {svc}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs" style={{ color: 'var(--ink-2)' }}>No downstream dependencies found.</p>
                  )}
                </section>
              )}
            </div>
          </div>
  )

  if (asPanel) {
    return (
      <FormPanel
        size="lg"
        icon={<FileText className="w-5 h-5" />}
        title="Create a New Event"
        subtitle="Register an operation, incident or deployment"
        onClose={() => onClose?.()}
        onSubmit={handleSubmit}
        submitLabel={createMutation.isPending ? 'Creating...' : 'Create Event'}
        submitIcon={<Plus className="w-4 h-4" />}
        submitting={createMutation.isPending}
        error={createMutation.isError && !frozen ? getErrorMessage() : undefined}
      >
        {freezeNotice}
        {body}
      </FormPanel>
    )
  }

  return (
    <div className="" style={{ background: 'transparent', color: 'var(--ink)' }}>
      <div className="max-w-5xl p-4 lg:px-space-7">
        {/* Header */}
        <div className="mb-5">
          <h1 className="text-display-lg mb-1">
            Create a New Event
          </h1>
          <p className="max-w-2xl leading-relaxed" style={{ color: 'var(--ink-2)' }}>
            Register a new operation, incident or deployment. Data accuracy ensures system integrity.
          </p>
        </div>

        {createMutation.isError && !frozen && (
          <div className="flex items-start gap-3 p-4 rounded-xl mb-8" style={{ background: 'var(--status-fail-wash)', border: '1px solid var(--status-fail)' }}>
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--status-fail)' }} />
            <div>
              <p className="text-sm font-medium" style={{ color: 'var(--status-fail)' }}>{getErrorMessage()}</p>
              {getErrorMessage().toLowerCase().includes('lock') && (
                <p className="text-xs mt-2" style={{ color: 'var(--ink-2)' }}>
                  View and manage locks on the <a href="/locks" className="underline" style={{ color: 'var(--ink)' }}>Locks page</a>
                </p>
              )}
            </div>
          </div>
        )}

        {showToast && <Toast message="Event created successfully!" onClose={() => setShowToast(false)} />}

        <form onSubmit={handleSubmit} className="space-y-4">
          {freezeNotice}
          {body}

          {/* Form Actions */}
          <div className="flex items-center justify-between pt-4" style={{ borderTop: '1px solid var(--rule)' }}>
            <button type="button" onClick={() => navigate(-1)}
              className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={createMutation.isPending}
              className="btn-primary">
              <Plus className="w-4 h-4" />
              {createMutation.isPending ? 'Creating...' : 'Create Event'}
            </button>
          </div>
        </form>
      </div>

    </div>
  )
}
