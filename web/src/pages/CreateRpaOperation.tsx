import { useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import { eventsApi } from '../lib/api'
import { catalogListQuery } from '../lib/queries'
import { useNavigate } from 'react-router-dom'
import { useMyName } from '../contexts/auth'
import { EventType, Priority, Status, Environment } from '../types/api'
import type { CreateEventRequest } from '../types/api'
import { convertEventForAPI } from '../lib/apiConverters'
import Toast from '../components/Toast'
import ServiceAutocomplete from '../components/ServiceAutocomplete'
import { AlertCircle, Bot, Clock, Search } from 'lucide-react'
import { DateTimePicker } from '../components/ui/date-time-picker'
import FormPanel from '../components/FormPanel'
import ChipSelect, { type ChipOption } from '../components/ChipSelect'
import { getEnvVisual, getStatusVisual } from '../lib/badgeVisuals'
import { getEnvironmentLabel } from '../lib/eventUtils'

interface CreateRpaOperationProps {
  asPanel?: boolean
  onClose?: () => void
  onSuccess?: () => void
}

export default function CreateRpaOperation({ asPanel = false, onClose, onSuccess }: CreateRpaOperationProps = {}) {
  const me = useMyName()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [showToast, setShowToast] = useState(false)

  const { data: catalogData, isLoading: catalogLoading } = useQuery({
    ...catalogListQuery,
  })

  const catalogServices = catalogData?.catalogs.map((c) => c.name).sort() || []

  const now = new Date()
  const defaultStartDate = now.toISOString()

  const [formData, setFormData] = useState<CreateEventRequest>({
    title: '',
    attributes: {
      message: '',
      source: 'tracker',
      type: EventType.RPA_USAGE,
      priority: Priority.P3,
      service: '',
      status: Status.START,
      environment: Environment.PRODUCTION,
      owner: me,
      startDate: defaultStartDate,
    },
    links: {},
  })

  const createMutation = useMutation({
    mutationFn: eventsApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] })
      if (asPanel) {
        onSuccess?.()
        return
      }
      setShowToast(true)
      setTimeout(() => { navigate('/rpa') }, 2000)
    },
    onError: (error) => {
      console.error('Error creating RPA Operation:', error)
    },
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setShowToast(false)

    let startDateISO: string | undefined
    let endDateISO: string | undefined
    if (formData.attributes.startDate) {
      const startDateTime = new Date(formData.attributes.startDate)
      startDateISO = startDateTime.toISOString()
      endDateISO = new Date(startDateTime.getTime() + 60 * 60 * 1000).toISOString()
    }

    const submitData: CreateEventRequest = {
      title: formData.title,
      attributes: {
        message: formData.attributes.message,
        type: EventType.RPA_USAGE,
        priority: formData.attributes.priority,
        source: 'tracker',
        service: formData.attributes.service,
        status: formData.attributes.status,
        environment: formData.attributes.environment,
        owner: formData.attributes.owner,
        startDate: startDateISO,
        endDate: endDateISO,
      },
      links: {},
    }

    createMutation.mutate(convertEventForAPI(submitData))
  }


  const inputCls = 'input h-auto min-h-control-md py-2'
  const labelCls = 'mb-1.5 block text-label'

  const SectionHeader = ({ icon, title, color }: { icon: ReactNode; title: string; color?: string }) => (
    <div className="flex items-center gap-2.5 mb-4">
      <span style={{ color: color || 'var(--ink)' }}>{icon}</span>
      <h3 className="text-display-sm">{title}</h3>
    </div>
  )

  const gridWrap = asPanel ? 'space-y-4' : 'grid grid-cols-1 md:grid-cols-12 gap-4'
  const leftCol = asPanel ? 'space-y-4' : 'md:col-span-8 space-y-4'
  const rightCol = asPanel ? 'space-y-4' : 'md:col-span-4 space-y-4'

  // Badge-style option sets
  const envOptions: ChipOption<Environment>[] = [
    Environment.PRODUCTION, Environment.PREPRODUCTION, Environment.UAT, Environment.RECETTE, Environment.INTEGRATION, Environment.DEVELOPMENT,
  ].map((v) => ({ value: v, label: getEnvironmentLabel(v) ?? String(v), visual: getEnvVisual(v) }))

  const statusOptions: ChipOption<Status>[] = [
    { value: Status.START, label: 'Started' },
    { value: Status.SUCCESS, label: 'Success' },
    { value: Status.FAILURE, label: 'Failure' },
    { value: Status.WARNING, label: 'Warning' },
    { value: Status.ERROR, label: 'Error' },
    { value: Status.DONE, label: 'Done' },
  ].map((o) => {
    const vis = getStatusVisual(o.value)
    return { ...o, visual: vis }
  })

  const body = (
    <div className={gridWrap}>

      {/* ── Left Column ── */}
      <div className={leftCol}>

              {/* Operation Information */}
              <section className="p-5 rounded-xl overflow-visible relative z-10" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
                <SectionHeader icon={<Search className="w-5 h-5" />} title="Operation Information" />
                <div className="space-y-6">
                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Operation Name <span style={{ color: 'var(--status-fail)' }}>*</span></label>
                    <input type="text" required value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      placeholder="e.g.: Automatic invoice processing, Customer data synchronization"
                      className={inputCls} />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="relative z-10">
                      <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Service / RPA Robot <span style={{ color: 'var(--status-fail)' }}>*</span></label>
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
                      <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Environment</label>
                      <ChipSelect ariaLabel="Environment" options={envOptions}
                        value={formData.attributes.environment as Environment}
                        onChange={(environment) => setFormData({ ...formData, attributes: { ...formData.attributes, environment } })} />
                    </div>
                  </div>

                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Operation Status</label>
                    <ChipSelect ariaLabel="Operation Status" options={statusOptions}
                      value={formData.attributes.status as Status}
                      onChange={(status) => setFormData({ ...formData, attributes: { ...formData.attributes, status } })} />
                  </div>

                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Description <span style={{ color: 'var(--status-fail)' }}>*</span></label>
                    <textarea required rows={4} value={formData.attributes.message}
                      onChange={(e) => setFormData({ ...formData, attributes: { ...formData.attributes, message: e.target.value } })}
                      placeholder="Describe the operation: number of items processed, results, any errors..."
                      className={inputCls + ' resize-none'} />
                  </div>

                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Owner <span style={{ color: 'var(--status-fail)' }}>*</span></label>
                    <input type="text" required value={formData.attributes.owner || ''}
                      onChange={(e) => setFormData({ ...formData, attributes: { ...formData.attributes, owner: e.target.value } })}
                      placeholder="e.g.: team-automation, rpa-team"
                      className={inputCls} />
                  </div>
                </div>
              </section>
            </div>

            {/* ── Right Column ── */}
            <div className={rightCol}>

              {/* Scheduling */}
              <section className="p-5 rounded-xl" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
                <SectionHeader icon={<Clock className="w-5 h-5" />} title="Scheduling" color={'var(--ink-2)'} />
                <div className="space-y-6">
                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Start Date</label>
                    <DateTimePicker
                      date={formData.attributes.startDate ? new Date(formData.attributes.startDate) : undefined}
                      setDate={(date) => setFormData({ ...formData, attributes: { ...formData.attributes, startDate: date?.toISOString() } })}
                      label="Select start date"
                    />
                  </div>
                  <p className="text-xs px-1" style={{ color: 'var(--ink-2)' }}>
                    End date will be automatically set to <strong>1 hour</strong> after the start date.
                  </p>
                </div>
              </section>

              {/* RPA info widget */}
              <section className="p-5 rounded-xl overflow-hidden relative" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
                <div className="flex flex-col items-center text-center py-2">
                  <Bot className="w-10 h-10 mb-4" style={{ color: 'var(--ink)' }} />
                  <h4 className="font-bold mb-3">RPA Operation</h4>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-2)' }}>
                    Robotic Process Automation refers to the automation of repetitive business processes by software robots.
                  </p>
                </div>
              </section>
            </div>
          </div>
  )

  if (asPanel) {
    return (
      <FormPanel
        icon={<Bot className="w-5 h-5" />}
        title="Create RPA Operation"
        subtitle="Track executions of robots and automation scripts"
        onClose={() => onClose?.()}
        onSubmit={handleSubmit}
        submitLabel={createMutation.isPending ? 'Creating...' : 'Create RPA Operation'}
        submitIcon={<Bot className="w-4 h-4" />}
        submitting={createMutation.isPending}
        error={createMutation.isError ? 'Error creating RPA operation. Please try again.' : undefined}
      >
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
            Create an RPA Operation
          </h1>
          <p className="max-w-2xl leading-relaxed" style={{ color: 'var(--ink-2)' }}>
            Track executions of your robots, automation scripts, or automated workflows.
          </p>
        </div>

        {createMutation.isError && (
          <div className="flex items-start gap-3 p-4 rounded-xl mb-8" style={{ background: 'var(--status-fail-wash)', border: '1px solid var(--status-fail)' }}>
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--status-fail)' }} />
            <p className="text-sm font-medium" style={{ color: 'var(--status-fail)' }}>Error creating RPA operation. Please try again.</p>
          </div>
        )}

        {showToast && <Toast message="RPA Operation created successfully!" onClose={() => setShowToast(false)} />}

        <form onSubmit={handleSubmit} className="space-y-4">
          {body}

          {/* Form Actions */}
          <div className="flex items-center justify-between pt-4" style={{ borderTop: '1px solid var(--rule)' }}>
            <button type="button" onClick={() => navigate('/rpa')}
              className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={createMutation.isPending}
              className="btn-primary">
              <Bot className="w-4 h-4" />
              {createMutation.isPending ? 'Creating...' : 'Create RPA Operation'}
            </button>
          </div>
        </form>
      </div>

    </div>
  )
}
