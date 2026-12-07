import { useQuery } from '@tanstack/react-query'
import { useMemo, useState, type ReactNode } from 'react'
import { BookOpen, Check, Github } from 'lucide-react'
import ServiceDrawer from '../components/catalog/ServiceDrawer'
import { getCatalogTypeLabel, getCommunicationChannelIcon, getCommunicationChannelLabel, getDashboardIcon, getDashboardLabel, getLanguageIcon, getLanguageLabel, getPlatformIcon, getPlatformLabel, getSLALabel } from '../components/catalog/visuals'
import { SlaStamp } from '../components/SlaStamp'
import { Cell, DataTable, Row, RowButton, SearchField } from '../components/ui/data-table'
import { Menu, MenuItem, MenuLabel } from '../components/ui/menu'
import { EmptyState, Loading, PageBody, Panel } from '../components/ui/panel'
import { catalogListQuery } from '../lib/queries'
import { cn } from '../lib/utils'
import { SLALevel, Platform, type Catalog } from '../types/api'

type CatalogFilter = 'type' | 'language' | 'platform' | 'sla' | 'owner'

const FILTERS: { key: CatalogFilter; label: string; valueOf: (catalog: Catalog) => string; labelOf: (value: string) => string; iconOf?: (value: string) => ReactNode }[] = [
  { key: 'type', label: 'Type', valueOf: (c) => String(c.type ?? '').toLowerCase(), labelOf: (v) => getCatalogTypeLabel(v) },
  { key: 'language', label: 'Language', valueOf: (c) => String(c.languages ?? '').toLowerCase(), labelOf: (v) => getLanguageLabel(v), iconOf: (v) => getLanguageIcon(v) },
  { key: 'platform', label: 'Platform', valueOf: (c) => String(c.platform ?? '').toLowerCase(), labelOf: (v) => getPlatformLabel(v as Platform), iconOf: (v) => getPlatformIcon(v as Platform) },
  { key: 'sla', label: 'SLA', valueOf: (c) => String(c.sla?.level ?? '').toLowerCase(), labelOf: (v) => getSLALabel(v as SLALevel) },
  { key: 'owner', label: 'Owner', valueOf: (c) => c.owner ?? '', labelOf: (v) => v },
]

const noFilter = (): Record<CatalogFilter, string[]> => ({ type: [], language: [], platform: [], sla: [], owner: [] })

function LinkIcon({ href, title, children }: { href: string; title: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" title={title} aria-label={title} className="text-ink-2 hover:text-ink">{children}</a>
}

export default function CatalogTable() {
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(noFilter)
  const [selectedService, setSelectedService] = useState<string | null>(null)

  const { data, isLoading, isError } = useQuery(catalogListQuery)
  const all = useMemo(() => data?.catalogs ?? [], [data])

  const catalogs = useMemo(() => {
    const q = search.trim().toLowerCase()
    return all.filter((catalog) =>
      FILTERS.every(({ key, valueOf }) => filters[key].length === 0 || filters[key].includes(valueOf(catalog))) &&
      (!q || [catalog.name, catalog.description, catalog.owner].some((text) => text?.toLowerCase().includes(q))),
    )
  }, [all, search, filters])

  const active = !!search || FILTERS.some(({ key }) => filters[key].length > 0)

  if (isLoading) return <Loading label="Loading catalog" />

  return (
    <PageBody>
      <div role="search" aria-label="Filter the catalog" className="flex flex-wrap items-center gap-1.5">
        <SearchField label="Name, description, owner" value={search} onChange={setSearch} />
        {FILTERS.map(({ key, label, valueOf, labelOf, iconOf }) => {
          const selected = filters[key]
          const values = [...new Set(all.map(valueOf))].filter((value) => value && value !== 'unspecified').sort()
          return (
            <Menu
              key={key}
              className={cn('inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap border px-2.5 text-[13px] font-medium hover:border-ink-2', selected.length ? 'border-ink-2 bg-raised text-ink' : 'border-rule-strong bg-field text-ink-2')}
              label={selected.length ? `${label}: ${labelOf(selected[0])}${selected.length > 1 ? ` +${selected.length - 1}` : ''}` : label}
            >
              {() => (
                <>
                  <MenuLabel>{label}</MenuLabel>
                  {values.length === 0 && <p className="px-2 py-2 text-small text-muted">No value</p>}
                  {values.map((value) => {
                    const on = selected.includes(value)
                    return (
                      <MenuItem key={value} selected={on} onClick={() => setFilters({ ...filters, [key]: on ? selected.filter((v) => v !== value) : [...selected, value] })}>
                        <span aria-hidden="true" className={cn('flex h-4 w-4 shrink-0 items-center justify-center border-[1.5px] text-on-action', on ? 'border-action bg-action' : 'border-rule-strong')}>{on && <Check className="h-3 w-3" strokeWidth={3.5} />}</span>
                        {iconOf?.(value)}
                        <span className="min-w-0 flex-1 truncate">{labelOf(value)}</span>
                        <span className="text-data-sm text-muted">{all.filter((catalog) => valueOf(catalog) === value).length}</span>
                      </MenuItem>
                    )
                  })}
                </>
              )}
            </Menu>
          )
        })}
        {active && <button type="button" onClick={() => { setSearch(''); setFilters(noFilter()) }} className="btn-ghost h-8">Clear</button>}
        <span className="ml-auto text-data-sm text-muted">{catalogs.length} of {all.length} items</span>
      </div>

      <Panel>
        {catalogs.length === 0 ? (
          <EmptyState title={isError ? 'The catalog could not be loaded' : 'No item'}>{isError ? 'Check that the Tracker API is reachable.' : active ? 'No item matches these filters.' : 'Add a service from the New menu.'}</EmptyState>
        ) : (
          <DataTable columns={['Name', 'Type', 'Language', 'Platform', 'SLA', 'Version', 'Owner', 'Links']}>
            {catalogs.map((catalog) => (
              <Row key={catalog.name} onClick={() => setSelectedService(catalog.name)}>
                <Cell className="max-w-[260px]"><RowButton onClick={() => setSelectedService(catalog.name)}>{catalog.name}</RowButton></Cell>
                <Cell className="text-ink-2">{getCatalogTypeLabel(catalog.type)}</Cell>
                <Cell><span className="flex items-center gap-2 text-ink-2">{getLanguageIcon(catalog.languages)}{getLanguageLabel(catalog.languages)}</span></Cell>
                <Cell>{catalog.platform && catalog.platform !== Platform.UNSPECIFIED ? <span className="flex items-center gap-2 text-ink-2">{getPlatformIcon(catalog.platform)}{getPlatformLabel(catalog.platform)}</span> : <span className="text-muted">—</span>}</Cell>
                <Cell><SlaStamp level={catalog.sla?.level} /></Cell>
                <Cell className="text-data text-ink-2">{catalog.version || '—'}</Cell>
                <Cell className="text-ink-2">{catalog.owner || '—'}</Cell>
                <Cell onClick={(e) => e.stopPropagation()}>
                  <span className="flex items-center gap-3">
                    {catalog.repository && <LinkIcon href={catalog.repository} title="Repository"><Github className="w-4 h-4" /></LinkIcon>}
                    {catalog.link && <LinkIcon href={catalog.link} title="Documentation"><BookOpen className="w-4 h-4" /></LinkIcon>}
                    {catalog.communicationChannels?.map((channel, i) => <LinkIcon key={i} href={channel.url} title={`${channel.name} (${getCommunicationChannelLabel(channel.type)})`}>{getCommunicationChannelIcon(channel.type)}</LinkIcon>)}
                    {catalog.dashboardLinks?.map((dashboard, i) => <LinkIcon key={i} href={dashboard.url} title={`${dashboard.name} (${getDashboardLabel(dashboard.type)})`}>{getDashboardIcon(dashboard.type)}</LinkIcon>)}
                  </span>
                </Cell>
              </Row>
            ))}
          </DataTable>
        )}
      </Panel>

      {selectedService && <ServiceDrawer name={selectedService} onClose={() => setSelectedService(null)} />}
    </PageBody>
  )
}
