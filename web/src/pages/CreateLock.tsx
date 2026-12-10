import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { ChipField, FieldGrid, FormSection, FormShell, TextField, type FormPlace } from '../components/form/Form'
import { useCan, useMyName } from '../contexts/auth'
import { locksApi } from '../lib/api'
import { getEnvVisual } from '../lib/badgeVisuals'
import { apiErrorMessage } from '../lib/errors'
import { getEnvironmentLabel } from '../lib/eventUtils'
import { catalogListQuery } from '../lib/queries'

const ENVIRONMENTS = ['production', 'preproduction', 'uat', 'recette', 'tnr', 'integration', 'development', 'mco']
const RESOURCES = ['deployment', 'operation', 'maintenance', 'migration']
// How long a lock lasts: a forgotten one would block the service for good.
const TTLS = [['1h', 3600], ['4h', 14400], ['1 day', 86400], ['1 week', 604800], ['Until unlocked', 0]] as const
const neutral = { bg: 'var(--status-run-wash)', text: 'var(--status-run)', border: 'var(--rule-strong)' }

export default function CreateLock({ asPanel, onClose, onSuccess }: FormPlace) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const me = useMyName()
  const { data: catalog } = useQuery({ ...catalogListQuery, enabled: useCan('catalog:read') })
  const [draft, setDraft] = useState({ service: '', who: me, environment: 'production', resource: 'deployment', event_id: '', ttl: '86400' })
  const edit = (changes: Partial<typeof draft>) => setDraft({ ...draft, ...changes })

  const create = useMutation({
    mutationFn: () => locksApi.create({ service: draft.service, who: draft.who, environment: draft.environment, resource: draft.resource, event_id: draft.event_id.trim() || undefined, ttl: draft.ttl === '0' ? undefined : `${draft.ttl}s` }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['locks'] })
      void queryClient.invalidateQueries({ queryKey: ['event-locks'] })
      if (asPanel) onSuccess?.()
      else navigate('/locks')
    },
  })

  return (
    <FormShell asPanel={asPanel} icon={<Lock className="h-5 w-5" />} title="New lock" subtitle="Nothing starts on a locked service, in that environment" submitLabel={create.isPending ? 'Locking' : 'Lock the service'} pending={create.isPending} error={create.isError ? apiErrorMessage(create.error, 'The service could not be locked') : null} onSubmit={() => create.mutate()} onCancel={() => (asPanel ? onClose?.() : navigate('/locks'))}>
      <FormSection title="Lock">
        <FieldGrid>
          <TextField label="Service" required autoFocus placeholder="Pick or type a service" suggestions={catalog?.catalogs.map((c) => c.name).sort() ?? []} value={draft.service} onChange={(service) => edit({ service })} />
          <TextField label="Locked by" required placeholder="john.doe, team-platform" value={draft.who} onChange={(who) => edit({ who })} />
        </FieldGrid>
        <ChipField label="Environment" options={ENVIRONMENTS.map((value) => ({ value, label: getEnvironmentLabel(value) ?? value, visual: getEnvVisual(value) }))} value={draft.environment} onChange={(environment) => edit({ environment })} />
        <ChipField label="For" options={RESOURCES.map((value) => ({ value, label: value, visual: neutral }))} value={draft.resource} onChange={(resource) => edit({ resource })} />
        <ChipField label="Ends" options={TTLS.map(([label, seconds]) => ({ value: String(seconds), label, visual: neutral }))} value={draft.ttl} onChange={(ttl) => edit({ ttl })} />
        <TextField label="Event ID" placeholder="Optional" hint="That event can still start under this lock." value={draft.event_id} onChange={(event_id) => edit({ event_id })} />
      </FormSection>
    </FormShell>
  )
}
