import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Package } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { CheckRow } from '../components/admin/adminUi'
import { ChipInput } from '../components/admin/ChipInput'
import { ChannelRows, DashboardRows, DeliverableRows, VulnerabilityRows } from '../components/catalog/ServiceLists'
import { getCatalogTypeLabel, getLanguageLabel } from '../components/catalog/visuals'
import { ChipField, Field, FieldGrid, FormSection, FormShell, SelectField, TextArea, TextField, type FormPlace } from '../components/form/Form'
import { EmptyState, Loading } from '../components/ui/panel'
import { catalogApi } from '../lib/api'
import { apiErrorMessage } from '../lib/errors'
import { catalogListQuery } from '../lib/queries'
import { CatalogType, Language, Platform, SLALevel, type Catalog, type SLA } from '../types/api'

const TYPES = [CatalogType.PROJECT, CatalogType.MODULE, CatalogType.LIBRARY, CatalogType.PACKAGE, CatalogType.CHART, CatalogType.CONTAINER, CatalogType.WORKFLOW]
const neutral = { bg: 'var(--status-run-wash)', text: 'var(--status-run)', border: 'var(--rule-strong)' }
const SLA_LEVELS: Partial<Record<SLALevel, string>> = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' }
const PLATFORMS: Partial<Record<Platform, string>> = {
  kubernetes: 'Kubernetes / EKS / AKS / GKE / Kapsule', ec2: 'EC2 / VM / Compute Engine / Instance', ecs: 'ECS / Container Instances', fargate: 'Fargate', cloud_run: 'Cloud Run', app_service: 'App Service',
  lambda: 'Lambda / Functions / Cloud Functions', step_functions: 'Step Functions / Logic Apps / Workflows', event_bridge: 'EventBridge / Event Grid / Eventarc',
  rds: 'RDS / SQL Database / Cloud SQL', dynamodb: 'DynamoDB / Cosmos DB / Firestore', s3: 'S3 / Blob Storage / Cloud Storage', cloudfront: 'CloudFront / CDN', api_gateway: 'API Gateway / API Management', cloudwatch: 'CloudWatch / Monitor',
  on_premise: 'On-premise', hybrid: 'Hybrid cloud', multi_cloud: 'Multi-cloud',
}
const blank: Catalog = { name: '', type: CatalogType.PROJECT, languages: Language.GOLANG, owner: '', version: '', platform: Platform.KUBERNETES }

const numberOf = (value: string) => (value === '' ? undefined : Number(value))

function ServiceForm({ entry, asPanel, onClose, onSuccess }: FormPlace & { entry?: Catalog }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data } = useQuery(catalogListQuery)
  const catalogs = data?.catalogs ?? []
  const [draft, setDraft] = useState<Catalog>(entry ?? blank)
  const edit = (changes: Partial<Catalog>) => setDraft((d) => ({ ...d, ...changes }))
  const editSla = (changes: Partial<SLA>) => edit({ sla: { ...draft.sla!, ...changes } })
  const others = catalogs.map((c) => c.name).filter((name) => name !== draft.name).sort()
  const name = draft.name.trim()

  const save = useMutation({
    mutationFn: () => catalogApi.createOrUpdate({ ...draft, name }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['catalog'] })
      if (asPanel) onSuccess?.()
      else navigate(`/catalog/${encodeURIComponent(name)}`)
    },
  })
  // Saving under the name of another service would replace it.
  const taken = !entry && catalogs.some((c) => c.name === name)
  const error = taken ? `${name} is already in the catalog` : save.isError ? apiErrorMessage(save.error, 'The service could not be saved') : null

  return (
    <FormShell asPanel={asPanel} icon={<Package className="h-5 w-5" />} title={entry ? `Edit ${entry.name}` : 'New service'} subtitle={entry ? 'The name of a service cannot change' : 'Add a service or a deliverable to the catalog'} submitLabel={save.isPending ? 'Saving' : entry ? 'Save' : 'Create service'} pending={save.isPending} error={error} onSubmit={() => { if (!taken) save.mutate() }} onCancel={() => (asPanel ? onClose?.() : navigate(entry ? `/catalog/${encodeURIComponent(entry.name)}` : '/catalog'))}>
      <FormSection title="Service">
        <FieldGrid>
          <TextField label="Name" required disabled={!!entry} autoFocus={!entry} placeholder="payment-api" value={draft.name} onChange={(value) => edit({ name: value })} />
          <TextField label="Owner" required placeholder="team-backend" value={draft.owner} onChange={(owner) => edit({ owner })} />
        </FieldGrid>
        <ChipField label="Type" options={TYPES.map((value) => ({ value, label: getCatalogTypeLabel(value), visual: neutral }))} value={draft.type} onChange={(type) => edit({ type })} />
        <FieldGrid>
          <SelectField label="Language" value={draft.languages} onChange={(languages) => edit({ languages: languages as Language })}>{Object.values(Language).map((value) => <option key={value} value={value}>{getLanguageLabel(value)}</option>)}</SelectField>
          <TextField label="Version" required placeholder="1.2.3" value={draft.version} onChange={(version) => edit({ version })} />
        </FieldGrid>
        {draft.type === CatalogType.PROJECT && (
          <SelectField label="Platform" value={draft.platform ?? Platform.UNSPECIFIED} onChange={(platform) => edit({ platform: platform as Platform })}>
            <option value={Platform.UNSPECIFIED}>Not set</option>
            {Object.entries(PLATFORMS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
        )}
        <TextArea label="Description" value={draft.description} onChange={(description) => edit({ description })} />
        <FieldGrid>
          <TextField label="Repository" type="url" placeholder="https://github.com/org/repo" value={draft.repository} onChange={(repository) => edit({ repository })} />
          <TextField label="Documentation" type="url" placeholder="https://docs.example.com" value={draft.link} onChange={(link) => edit({ link })} />
        </FieldGrid>
      </FormSection>

      <FormSection title="Dependencies">
        <FieldGrid>
          <Field label="Needs" hint="What this service depends on.">{(id) => <ChipInput id={id} suggestions={others} values={draft.dependenciesIn ?? []} onChange={(dependenciesIn) => edit({ dependenciesIn })} placeholder="Service name, then Enter" />}</Field>
          <Field label="Needed by" hint="What depends on this service.">{(id) => <ChipInput id={id} suggestions={others} values={draft.dependenciesOut ?? []} onChange={(dependenciesOut) => edit({ dependenciesOut })} placeholder="Service name, then Enter" />}</Field>
        </FieldGrid>
      </FormSection>

      <FormSection title="SLA">
        <CheckRow id="service-sla" label="This service has an SLA" checked={!!draft.sla} onChange={(on) => edit({ sla: on ? { level: SLALevel.MEDIUM, uptimePercentage: 99.5, responseTimeMs: 500 } : undefined })} />
        {draft.sla && (
          <>
            <div className="grid gap-4 md:grid-cols-3">
              <SelectField label="Level" value={draft.sla.level} onChange={(level) => editSla({ level: level as SLALevel })}>{Object.entries(SLA_LEVELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</SelectField>
              <TextField label="Uptime (%)" type="number" step="0.001" min={0} max={100} value={draft.sla.uptimePercentage} onChange={(value) => editSla({ uptimePercentage: numberOf(value) })} />
              <TextField label="Response time (ms)" type="number" min={0} value={draft.sla.responseTimeMs} onChange={(value) => editSla({ responseTimeMs: numberOf(value) })} />
            </div>
            <TextField label="Details" value={draft.sla.description} onChange={(description) => editSla({ description })} />
          </>
        )}
      </FormSection>

      {draft.type === CatalogType.PROJECT && <DeliverableRows rows={draft.usedDeliverables ?? []} catalogs={catalogs} onChange={(usedDeliverables) => edit({ usedDeliverables })} />}
      <ChannelRows rows={draft.communicationChannels ?? []} onChange={(communicationChannels) => edit({ communicationChannels })} />
      <DashboardRows rows={draft.dashboardLinks ?? []} onChange={(dashboardLinks) => edit({ dashboardLinks })} />
      <VulnerabilityRows summary={draft.vulnerabilitySummary} onChange={(vulnerabilitySummary) => edit({ vulnerabilitySummary })} />
    </FormShell>
  )
}

/** /catalog/create, /catalog/edit/:name, and the drawer. */
export default function CreateCatalog(place: FormPlace) {
  const { name } = useParams()
  const editing = !!name && !place.asPanel
  const { data: entry, isPending, isError } = useQuery({ queryKey: ['catalog', 'entry', name], queryFn: () => catalogApi.get(name!), enabled: editing, staleTime: 0, gcTime: 0 })
  if (!editing) return <ServiceForm {...place} />
  if (isPending) return <Loading label="Loading service" />
  if (isError) return <EmptyState title={`${name} could not be loaded`} />
  return <ServiceForm key={entry.name} {...place} entry={entry} />
}
