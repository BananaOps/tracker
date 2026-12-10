import { CatalogType, CommunicationType, DashboardType, type Catalog, type CommunicationChannel, type DashboardLink, type UsedDeliverable, type VulnerabilitySource, type VulnerabilitySummary } from '@/types/api'
import { getCatalogTypeLabel } from './visuals'
import { FormSection, RowsSection, SelectField, TextField } from '../form/Form'

const CHANNELS: Partial<Record<CommunicationType, string>> = { slack: 'Slack', teams: 'Microsoft Teams', email: 'Email', discord: 'Discord', mattermost: 'Mattermost', telegram: 'Telegram' }
const DASHBOARDS: Partial<Record<DashboardType, string>> = { grafana: 'Grafana', datadog: 'Datadog', newrelic: 'New Relic', prometheus: 'Prometheus', kibana: 'Kibana', splunk: 'Splunk', dynatrace: 'Dynatrace', appdynamics: 'AppDynamics', custom: 'Custom' }
const SCANS = { sca: 'Dependencies (SCA)', sast: 'Code (SAST)', container: 'Container', iac: 'Infrastructure (IaC)', secrets: 'Secrets', license: 'License', malware: 'Malware' }
const COUNTS = [['criticalCount', 'Critical'], ['highCount', 'High'], ['mediumCount', 'Medium'], ['lowCount', 'Low'], ['infoCount', 'Info']] as const

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)

interface LinkRow<T extends string> { type: T; name: string; url: string; description?: string }

function LinkFields<T extends string>({ row, labels, placeholder, edit }: { row: LinkRow<T>; labels: Record<string, string>; placeholder: string; edit: (changes: Partial<LinkRow<T>>) => void }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <SelectField label="Type" value={row.type} onChange={(type) => edit({ type: type as T })}>{options(labels)}</SelectField>
      <TextField label="Name" required value={row.name} onChange={(name) => edit({ name })} />
      <TextField label="URL" type="url" required placeholder={placeholder} value={row.url} onChange={(url) => edit({ url })} />
      <TextField label="Description" value={row.description} onChange={(description) => edit({ description })} />
    </div>
  )
}

export function ChannelRows({ rows, onChange }: { rows: CommunicationChannel[]; onChange: (rows: CommunicationChannel[]) => void }) {
  return (
    <RowsSection title="Channels" item="channel" empty="Where to reach the team: Slack, email…" rows={rows} blank={{ type: CommunicationType.SLACK, name: '', url: '' }} onChange={onChange}>
      {(row, edit) => <LinkFields row={row} edit={edit} labels={CHANNELS as Record<string, string>} placeholder={row.type === CommunicationType.EMAIL ? 'mailto:team@example.com' : 'https://'} />}
    </RowsSection>
  )
}

export function DashboardRows({ rows, onChange }: { rows: DashboardLink[]; onChange: (rows: DashboardLink[]) => void }) {
  return (
    <RowsSection title="Dashboards" item="dashboard" empty="Grafana, Datadog and others." rows={rows} blank={{ type: DashboardType.GRAFANA, name: '', url: '' }} onChange={onChange}>
      {(row, edit) => <LinkFields row={row} edit={edit} labels={DASHBOARDS as Record<string, string>} placeholder="https://" />}
    </RowsSection>
  )
}

const DELIVERABLES = [CatalogType.PACKAGE, CatalogType.CHART, CatalogType.CONTAINER, CatalogType.MODULE, CatalogType.LIBRARY]

export function DeliverableRows({ rows, catalogs, onChange }: { rows: UsedDeliverable[]; catalogs: Catalog[]; onChange: (rows: UsedDeliverable[]) => void }) {
  const known = catalogs.filter((c) => DELIVERABLES.includes(c.type)).sort((a, b) => a.name.localeCompare(b.name))
  return (
    <RowsSection title="Deliverables used" item="deliverable" empty="Packages, charts, containers, modules and libraries this project uses." rows={rows} blank={{ name: '', type: CatalogType.PACKAGE, versionUsed: '' }} onChange={onChange}>
      {(row, edit) => {
        const entry = known.find((c) => c.name === row.name)
        const hint = [entry?.referenceVersion && `reference ${entry.referenceVersion}`, entry?.latestVersion && `latest ${entry.latestVersion}`].filter(Boolean).join(', ')
        // A known deliverable brings its type and the version to use.
        const pick = (name: string) => {
          const found = known.find((c) => c.name === name)
          edit(found ? { name, type: found.type, versionUsed: found.referenceVersion || found.latestVersion || row.versionUsed } : { name })
        }
        return (
          <div className="grid gap-3 md:grid-cols-2">
            <TextField label="Deliverable" required suggestions={known.map((c) => c.name)} value={row.name} onChange={pick} />
            <TextField label="Version" required suggestions={entry?.availableVersions ?? []} hint={hint || undefined} value={row.versionUsed} onChange={(versionUsed) => edit({ versionUsed })} />
            <SelectField label="Type" value={row.type} onChange={(type) => edit({ type: type as CatalogType })}>{DELIVERABLES.map((type) => <option key={type} value={type}>{getCatalogTypeLabel(type)}</option>)}</SelectField>
            <TextField label="Description" value={row.description} onChange={(description) => edit({ description })} />
          </div>
        )
      }}
    </RowsSection>
  )
}

const blankSource: VulnerabilitySource = { name: '', type: 'sca', criticalCount: 0, highCount: 0, mediumCount: 0, lowCount: 0, infoCount: 0, totalCount: 0 }

/** The summary adds up its sources. */
function summarize(sources: VulnerabilitySource[]): VulnerabilitySummary | undefined {
  if (sources.length === 0) return undefined
  const summary: VulnerabilitySummary = { criticalCount: 0, highCount: 0, mediumCount: 0, lowCount: 0, infoCount: 0, totalCount: 0, lastUpdated: new Date().toISOString(), sources: [] }
  for (const source of sources) {
    const totalCount = COUNTS.reduce((sum, [key]) => sum + source[key], 0)
    for (const [key] of COUNTS) summary[key] += source[key]
    summary.totalCount += totalCount
    summary.sources!.push({ ...source, totalCount })
  }
  return summary
}

export function VulnerabilityRows({ summary, onChange }: { summary?: VulnerabilitySummary; onChange: (summary?: VulnerabilitySummary) => void }) {
  // Counts sent through the API may come without their sources.
  if (summary && !summary.sources?.length && summary.totalCount > 0) {
    return (
      <FormSection title="Vulnerabilities" aside={<button type="button" className="btn-secondary ml-auto h-control-sm text-xs" onClick={() => onChange(undefined)}>Clear</button>}>
        <p className="text-small text-ink-2">{COUNTS.map(([key, label]) => `${summary[key]} ${label.toLowerCase()}`).join(', ')}, without details of the sources.</p>
      </FormSection>
    )
  }
  return (
    <RowsSection title="Vulnerabilities" item="source" empty="Results of the security scans." rows={summary?.sources ?? []} blank={blankSource} onChange={(sources) => onChange(summarize(sources))}>
      {(row, edit) => (
        <div className="flex flex-col gap-3">
          <div className="grid gap-3 md:grid-cols-3">
            <TextField label="Source" required placeholder="Trivy" value={row.name} onChange={(name) => edit({ name })} />
            <SelectField label="Scan" value={row.type} onChange={(type) => edit({ type })}>{options(SCANS)}</SelectField>
            <TextField label="Report URL" type="url" value={row.url} onChange={(url) => edit({ url })} />
          </div>
          <div className="grid grid-cols-5 gap-2">
            {COUNTS.map(([key, label]) => <TextField key={key} label={label} type="number" min={0} value={row[key]} onChange={(value) => edit({ [key]: Math.max(0, parseInt(value) || 0) })} />)}
          </div>
        </div>
      )}
    </RowsSection>
  )
}
