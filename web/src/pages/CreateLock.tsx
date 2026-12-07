import { useState, useEffect, type FormEvent, type ReactNode } from 'react'
import { apiErrorMessage } from '../lib/errors'
import { useNavigate } from 'react-router-dom'
import { locksApi, catalogApi } from '../lib/api'
import { Lock, AlertCircle, Plus } from 'lucide-react'
import { getEnvironmentLabel } from '../lib/eventUtils'
import ServiceAutocomplete from '../components/ServiceAutocomplete'
import FormPanel from '../components/FormPanel'
import ChipSelect, { type ChipOption } from '../components/ChipSelect'
import { getEnvVisual } from '../lib/badgeVisuals'

interface CreateLockProps {
  asPanel?: boolean
  onClose?: () => void
  onSuccess?: () => void
}

export default function CreateLock({ asPanel = false, onClose, onSuccess }: CreateLockProps = {}) {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [services, setServices] = useState<string[]>([])
  const [loadingServices, setLoadingServices] = useState(true)
  
  const [formData, setFormData] = useState({
    service: '',
    who: '',
    environment: '',
    resource: '',
    event_id: '',
  })

  const environments = [
    'development',
    'integration',
    'tnr',
    'uat',
    'recette',
    'preproduction',
    'production',
    'mco',
  ]

  const resources = [
    'deployment',
    'operation',
    'maintenance',
    'migration',
  ]

  useEffect(() => {
    const fetchServices = async () => {
      try {
        setLoadingServices(true)
        const data = await catalogApi.list()
        const serviceNames = data.catalogs.map((catalog: { name: string }) => catalog.name).sort()
        setServices(serviceNames)
      } catch (err) {
        console.error('Error loading services:', err)
      } finally {
        setLoadingServices(false)
      }
    }

    fetchServices()
  }, [])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    
    if (!formData.service || !formData.who || !formData.environment) {
      setError('Service, Locked By, and Environment fields are required')
      return
    }

    try {
      setLoading(true)
      setError(null)
      
      const lockData: Parameters<typeof locksApi.create>[0] = {
        service: formData.service,
        who: formData.who,
        environment: formData.environment,
        ...(formData.resource ? { resource: formData.resource } : {}),
        ...(formData.event_id ? { event_id: formData.event_id } : {}),
      }
      
      await locksApi.create(lockData)
      if (asPanel) {
        onSuccess?.()
      } else {
        navigate('/locks')
      }
    } catch (err) {
      const errorMessage = apiErrorMessage(err, 'Error creating lock')
      let displayMessage = errorMessage
      if (errorMessage.includes('already locked') || errorMessage.includes('is already locked')) {
        displayMessage = `Service ${formData.service} is already locked in ${formData.environment}. Please check the Locks page.`
      } else if (errorMessage.toLowerCase().includes('internal error')) {
        displayMessage = `Cannot create lock: Service ${formData.service} may already be locked. Please check the Locks page.`
      }
      setError(displayMessage)
      console.error(err)
    } finally {
      setLoading(false)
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

  const gridWrap = asPanel ? 'space-y-4' : 'grid grid-cols-1 md:grid-cols-12 gap-4'
  const leftCol = asPanel ? 'space-y-4' : 'md:col-span-8 space-y-4'
  const rightCol = asPanel ? 'space-y-4' : 'md:col-span-4 space-y-4'

  // Badge-style option sets
  const envOptions: ChipOption<string>[] = environments.map((env) => ({
    value: env, label: getEnvironmentLabel(env) ?? env, visual: getEnvVisual(env),
  }))

  const neutralVisual = { bg: 'var(--status-run-wash)', text: 'var(--status-run)', border: 'var(--rule-strong)' }
  const resourceOptions: ChipOption<string>[] = resources.map((res) => ({
    value: res, label: res.charAt(0).toUpperCase() + res.slice(1), visual: neutralVisual,
  }))

  const body = (
    <div className={gridWrap}>

      {/* ── Left Column ── */}
      <div className={leftCol}>

              <section className="p-5 rounded-xl" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
                <SectionHeader icon={<Lock className="w-5 h-5" />} title="Lock Configuration" />
                <div className="space-y-6">

                  <div>
                    <label className={labelCls} style={{ color: 'var(--ink-2)' }}>
                      Service <span style={{ color: 'var(--status-fail)' }}>*</span>
                    </label>
                    <ServiceAutocomplete
                      id="service"
                      value={formData.service}
                      onChange={(value) => setFormData({ ...formData, service: value })}
                      services={services}
                      loading={loadingServices}
                      required
                      placeholder="Type to search or select a service"
                    />
                    {services.length === 0 && !loadingServices && (
                      <p className="text-xs mt-1" style={{ color: 'var(--ink-2)' }}>
                        No services found in catalog. You can enter the name manually.
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label className={labelCls} style={{ color: 'var(--ink-2)' }}>
                        Locked By <span style={{ color: 'var(--status-fail)' }}>*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.who}
                        onChange={(e) => setFormData({ ...formData, who: e.target.value })}
                        placeholder="e.g., john.doe, team-platform"
                        className={inputCls}
                      />
                    </div>

                    <div>
                      <label className={labelCls} style={{ color: 'var(--ink-2)' }}>
                        Environment <span style={{ color: 'var(--status-fail)' }}>*</span>
                      </label>
                      <ChipSelect ariaLabel="Environment" options={envOptions}
                        value={formData.environment}
                        onChange={(environment) => setFormData({ ...formData, environment })} />
                    </div>

                    <div>
                      <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Resource</label>
                      <ChipSelect ariaLabel="Resource" options={resourceOptions}
                        value={formData.resource}
                        onChange={(resource) => setFormData({ ...formData, resource })} />
                    </div>

                    <div>
                      <label className={labelCls} style={{ color: 'var(--ink-2)' }}>Event ID</label>
                      <input
                        type="text"
                        value={formData.event_id}
                        onChange={(e) => setFormData({ ...formData, event_id: e.target.value })}
                        placeholder="e.g., 123e4567-e89b-12d3..."
                        className={inputCls}
                      />
                    </div>
                  </div>
                </div>
              </section>
            </div>

            {/* ── Right Column ── */}
            <div className={rightCol}>
              <section className="p-5 rounded-xl overflow-hidden relative" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
                <div className="flex flex-col items-center text-center py-2">
                  <Lock className="w-10 h-10 mb-4" style={{ color: formData.service ? 'var(--status-fail)' : 'var(--ink-2)' }} />
                  <h4 className="font-bold mb-3">What is a lock?</h4>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-2)' }}>
                    A lock prevents concurrent deployments or operations on a service. Only one team member can deploy or modify a locked service at a time.
                  </p>
                  {formData.service && formData.environment && (
                    <div className="mt-6 w-full p-3 rounded-lg text-left" style={{ background: 'var(--status-fail-wash)', border: '1px solid var(--status-fail)' }}>
                      <p className="text-xs font-bold mb-1" style={{ color: 'var(--status-fail)' }}>Will lock</p>
                      <p className="text-sm font-bold">{formData.service}</p>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--ink-2)' }}>{getEnvironmentLabel(formData.environment)}</p>
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>
  )

  if (asPanel) {
    return (
      <FormPanel
        icon={<Lock className="w-5 h-5" />}
        title="New Lock"
        subtitle="Prevent concurrent deployments or operations"
        onClose={() => onClose?.()}
        onSubmit={handleSubmit}
        submitLabel={loading ? 'Creating...' : 'Create Lock'}
        submitIcon={<Plus className="w-4 h-4" />}
        submitting={loading}
        error={error || undefined}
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
            New Lock
          </h1>
          <p className="max-w-2xl leading-relaxed" style={{ color: 'var(--ink-2)' }}>
            Lock a service to prevent concurrent deployments or operations.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-3 p-4 rounded-xl mb-8"
            style={{ background: 'var(--status-fail-wash)', border: '1px solid var(--status-fail)' }}>
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--status-fail)' }} />
            <p className="text-sm font-medium" style={{ color: 'var(--status-fail)' }}>{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {body}

          {/* Form Actions */}
          <div className="flex items-center justify-between pt-4" style={{ borderTop: '1px solid var(--rule)' }}>
            <button
              type="button"
              onClick={() => navigate('/locks')}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary"
            >
              {loading
                ? <><div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" /> Creating...</>
                : <><Plus className="w-4 h-4" /> Create Lock</>
              }
            </button>
          </div>
        </form>
      </div>

    </div>
  )
}
