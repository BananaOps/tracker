import { useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import { eventsApi } from '../lib/api'
import { catalogListQuery } from '../lib/queries'
import { useNavigate } from 'react-router-dom'
import { useMyName } from '../contexts/auth'
import { EventType, Priority, Status, Environment } from '../types/api'
import type { CreateEventRequest } from '../types/api'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCodeBranch } from '@fortawesome/free-solid-svg-icons'
import { convertEventForAPI } from '../lib/apiConverters'
import Toast from '../components/Toast'
import ServiceAutocomplete from '../components/ServiceAutocomplete'
import { AlertCircle, GitBranch, Link2, Ticket, Plus } from 'lucide-react'
import FormPanel from '../components/FormPanel'
import ChipSelect, { type ChipOption } from '../components/ChipSelect'
import { getEnvVisual, getPriorityVisual, getStatusVisual } from '../lib/badgeVisuals'
import { getEnvironmentLabel } from '../lib/eventUtils'

interface CreateDriftProps {
  asPanel?: boolean
  onClose?: () => void
  onSuccess?: () => void
}

export default function CreateDrift({ asPanel = false, onClose, onSuccess }: CreateDriftProps = {}) {
  const me = useMyName()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [showToast, setShowToast] = useState(false)

  const { data: catalogData, isLoading: catalogLoading } = useQuery({
    ...catalogListQuery,
  })

  const catalogServices = catalogData?.catalogs.map((c) => c.name).sort() || []

  const [formData, setFormData] = useState<CreateEventRequest>({
    title: '',
    attributes: {
      message: '',
      source: 'tracker',
      type: EventType.DRIFT,
      priority: Priority.P2,
      service: '',
      status: Status.OPEN,
      environment: Environment.PRODUCTION,
      impact: false,
      owner: me,
    },
    links: {},
  })

  const createMutation = useMutation({
    mutationFn: eventsApi.create,
    onSuccess: () => {
      if (asPanel) {
        onSuccess?.()
        return
      }
      queryClient.invalidateQueries({ queryKey: ['events'] })
      setShowToast(true)
      setTimeout(() => { navigate('/drifts') }, 2000)
    },
    onError: (error) => {
      console.error('Error creating drift:', error)
    },
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setShowToast(false)
    createMutation.mutate(convertEventForAPI(formData))
  }


  const inputCls = 'input h-auto min-h-control-md py-2'
  const labelCls = 'mb-1.5 block text-label'

  const SectionHeader = ({ icon, title, color }: { icon: ReactNode; title: string; color?: string }) => (
    <div className="flex items-center gap-2.5 mb-4">
      <span style={{ color: color || 'var(--ink)' }}>{icon}</span>
      <h3 className="text-display-sm">{title}</h3>
    </div>
  )

  // Downstream services
  const selectedCatalog = catalogData?.catalogs.find((c) => c.name === formData.attributes.service)
  const downstreamServices: string[] = selectedCatalog?.dependenciesOut || []

  // Badge-style option sets
  const envOptions: ChipOption<Environment>[] = [
    Environment.PRODUCTION, Environment.PREPRODUCTION, Environment.UAT, Environment.RECETTE, Environment.INTEGRATION, Environment.DEVELOPMENT,
  ].map((v) => ({ value: v, label: getEnvironmentLabel(v) ?? String(v), visual: getEnvVisual(v) }))

  const priorityOptions: ChipOption<Priority>[] = [
    { value: Priority.P1, label: 'P1 · Critical' },
    { value: Priority.P2, label: 'P2 · High' },
    { value: Priority.P3, label: 'P3 · Medium' },
    { value: Priority.P4, label: 'P4 · Low' },
    { value: Priority.P5, label: 'P5 · Very Low' },
  ].map((o) => ({ ...o, visual: getPriorityVisual(o.value) }))

  const statusOptions: ChipOption<Status>[] = [
    { value: Status.OPEN, label: 'Open' },
    { value: Status.START, label: 'In Progress' },
    { value: Status.DONE, label: 'Resolved' },
    { value: Status.CLOSE, label: 'Closed' },
  ].map((o) => {
    const vis = getStatusVisual(o.value)
    return { ...o, visual: vis }
  })

  const impactOptions: ChipOption<'no' | 'yes'>[] = [
    { value: 'no', label: 'No Impact', visual: { bg: 'var(--status-ok-wash)', text: 'var(--status-ok)', border: 'var(--status-ok)' } },
    { value: 'yes', label: 'Impact', visual: { bg: 'var(--status-fail-wash)', text: 'var(--status-fail)', border: 'var(--status-fail)' }, icon: <i className="fa-solid fa-meteor text-[10px]" /> },
  ]

  const gridWrap = asPanel ? 'space-y-4' : 'grid grid-cols-1 md:grid-cols-12 gap-4'
  const leftCol = asPanel ? 'space-y-4' : 'md:col-span-8 space-y-4'
  const rightCol = asPanel ? 'space-y-4' : 'md:col-span-4 space-y-4'

  const body = (
    <div className={gridWrap}>

      {/* ── Left Column ── */}
      <div className={leftCol}>

              {/* Drift Information */}
              <section className="p-5 rounded-xl overflow-visible relative z-10" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
                <SectionHeader icon={<FontAwesomeIcon icon={faCodeBranch} className="w-5 h-5" />} title="Drift Information" />
                <div className="space-y-6">
                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Drift Title <span style={{ color: 'var(--status-fail)' }}>*</span></label>
                    <input type="text" required value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      placeholder="e.g.: Drift detected on load balancer configuration"
                      className={inputCls} />
                  </div>

                  <div className="relative z-10">
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Affected Service <span style={{ color: 'var(--status-fail)' }}>*</span></label>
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

                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Priority</label>
                    <ChipSelect ariaLabel="Priority" options={priorityOptions}
                      value={formData.attributes.priority as Priority}
                      onChange={(priority) => setFormData({ ...formData, attributes: { ...formData.attributes, priority } })} />
                  </div>
                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Status</label>
                    <ChipSelect ariaLabel="Status" options={statusOptions}
                      value={formData.attributes.status as Status}
                      onChange={(status) => setFormData({ ...formData, attributes: { ...formData.attributes, status } })} />
                  </div>

                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Description <span style={{ color: 'var(--status-fail)' }}>*</span></label>
                    <textarea required rows={4} value={formData.attributes.message}
                      onChange={(e) => setFormData({ ...formData, attributes: { ...formData.attributes, message: e.target.value } })}
                      placeholder="Describe the detected drift: what configuration changed, expected vs actual state..."
                      className={inputCls + ' resize-none'} />
                  </div>

                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Owner <span style={{ color: 'var(--status-fail)' }}>*</span></label>
                    <input type="text" required value={formData.attributes.owner || ''}
                      onChange={(e) => setFormData({ ...formData, attributes: { ...formData.attributes, owner: e.target.value } })}
                      placeholder="e.g.: team-platform, john.doe"
                      className={inputCls} />
                  </div>

                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Impact</label>
                    <ChipSelect ariaLabel="Impact" options={impactOptions}
                      value={formData.attributes.impact ? 'yes' : 'no'}
                      onChange={(v) => setFormData({ ...formData, attributes: { ...formData.attributes, impact: v === 'yes' } })} />
                  </div>
                </div>
              </section>

              {/* Resources */}
              <section className="p-5 rounded-xl" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
                <SectionHeader icon={<Link2 className="w-5 h-5" />} title="Resources" />
                <div>
                  <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Ticket Jira</label>
                  <div className="relative">
                    <Ticket className="absolute left-3 top-3 w-4 h-4" style={{ color: 'var(--ink-2)' }} />
                    <input type="url" value={formData.links?.ticket || ''}
                      onChange={(e) => setFormData({ ...formData, links: { ...formData.links, ticket: e.target.value } })}
                      placeholder="e.g.: https://jira.company.com/browse/DRIFT-123"
                      className={inputCls + ' pl-10'} />
                  </div>
                </div>
              </section>
            </div>

            {/* ── Right Column ── */}
            <div className={rightCol}>

              {/* Downstream Services */}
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
        icon={<GitBranch className="w-5 h-5" />}
        title="Create a Drift"
        subtitle="Register a configuration deviation on a resource"
        onClose={() => onClose?.()}
        onSubmit={handleSubmit}
        submitLabel={createMutation.isPending ? 'Creating...' : 'Create Drift'}
        submitIcon={<Plus className="w-4 h-4" />}
        submitting={createMutation.isPending}
        error={createMutation.isError ? 'Error creating drift. Please try again.' : undefined}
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
            Create a Drift
          </h1>
          <p className="max-w-2xl leading-relaxed" style={{ color: 'var(--ink-2)' }}>
            Register a configuration deviation detected between the expected and actual state of a resource.
          </p>
        </div>

        {createMutation.isError && (
          <div className="flex items-start gap-3 p-4 rounded-xl mb-8" style={{ background: 'var(--status-fail-wash)', border: '1px solid var(--status-fail)' }}>
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--status-fail)' }} />
            <p className="text-sm font-medium" style={{ color: 'var(--status-fail)' }}>Error creating drift. Please try again.</p>
          </div>
        )}

        {showToast && <Toast message="Drift created successfully!" onClose={() => setShowToast(false)} />}

        <form onSubmit={handleSubmit} className="space-y-4">
          {body}

          {/* Form Actions */}
          <div className="flex items-center justify-between pt-4" style={{ borderTop: '1px solid var(--rule)' }}>
            <button type="button" onClick={() => navigate('/drifts')}
              className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={createMutation.isPending}
              className="btn-primary">
              <GitBranch className="w-4 h-4" />
              {createMutation.isPending ? 'Creating...' : 'Create Drift'}
            </button>
          </div>
        </form>
      </div>

    </div>
  )
}
