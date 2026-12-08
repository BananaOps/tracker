import { useState } from 'react'
import { Activity, Boxes, Database, HardDrive, MessageSquare, Network, Pencil, Plus, Shield, Trash2, Zap } from 'lucide-react'
import { INFRASTRUCTURE, infrastructureCategory, infrastructureLabel, providerIcon, PROVIDERS } from '@/lib/infrastructure'
import type { InfrastructureResource, InfrastructureType } from '@/types/api'
import ConfirmDialog from '../ui/confirm-dialog'
import { Cell, DataTable, Row } from '../ui/data-table'
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog'
import { EmptyState, Panel } from '../ui/panel'

const ICONS: Record<string, typeof Database> = { database: Database, storage: HardDrive, network: Network, messaging: MessageSquare, cache: Zap, security: Shield, monitoring: Activity }

function ResourceIcon({ resource }: { resource: InfrastructureResource }) {
  const src = providerIcon(resource.type, resource.provider)
  if (src) return <img src={src} alt="" className="h-5 w-5 shrink-0" />
  const Icon = ICONS[infrastructureCategory(resource.type)] ?? Boxes
  return <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-ink-2" strokeWidth={1.8} />
}

const blank = (): InfrastructureResource => ({ id: `infra-${Date.now()}`, name: '', type: 'database_postgresql', description: '', provider: 'AWS', region: '', endpoint: '', metadata: {}, connectedServices: [] })

interface InfrastructureListProps {
  resources: InfrastructureResource[]
  saving: boolean
  readOnly?: boolean
  onChange: (resources: InfrastructureResource[], message: string) => void
}

/** Databases, queues, buckets… of a service, with their form. */
export default function InfrastructureList({ resources, saving, readOnly, onChange }: InfrastructureListProps) {
  const [draft, setDraft] = useState<InfrastructureResource | null>(null)
  const [removing, setRemoving] = useState<InfrastructureResource | null>(null)
  const known = !!draft && resources.some((resource) => resource.id === draft.id)
  const edit = (changes: Partial<InfrastructureResource>) => setDraft((current) => current && { ...current, ...changes })

  const save = () => {
    if (!draft) return
    const resource = { ...draft, name: draft.name.trim() }
    onChange(known ? resources.map((r) => (r.id === resource.id ? resource : r)) : [...resources, resource], known ? 'Resource updated' : 'Resource added')
    setDraft(null)
  }

  return (
    <Panel
      title="Infrastructure"
      aside={!readOnly && <button type="button" disabled={saving} onClick={() => setDraft(blank())} className="btn-secondary ml-auto h-control-sm text-xs"><Plus aria-hidden="true" className="h-3.5 w-3.5" />Add resource</button>}
    >
      {resources.length === 0 ? (
        <EmptyState title="No resource">Declare the databases, queues or buckets this service relies on.</EmptyState>
      ) : (
        <DataTable columns={['Resource', 'Type', 'Provider', 'Endpoint', '']}>
          {resources.map((resource) => (
            <Row key={resource.id}>
              <Cell className="max-w-[240px]">
                <span className="flex items-center gap-2.5">
                  <ResourceIcon resource={resource} />
                  <span className="flex min-w-0 flex-col"><span className="truncate font-semibold">{resource.name}</span>{resource.description && <span className="truncate text-xs text-muted" title={resource.description}>{resource.description}</span>}</span>
                </span>
              </Cell>
              <Cell className="text-ink-2">{infrastructureLabel(resource.type)}</Cell>
              <Cell className="text-ink-2">{[resource.provider, resource.region].filter(Boolean).join(' · ') || '—'}</Cell>
              <Cell className="max-w-[200px] truncate text-data text-ink-2" title={resource.endpoint}>{resource.endpoint || '—'}</Cell>
              <Cell>
                {!readOnly && <span className="flex justify-end gap-1">
                  <button type="button" disabled={saving} aria-label={`Edit ${resource.name}`} onClick={() => setDraft(resource)} className="btn-ghost h-control-sm w-control-sm px-0"><Pencil aria-hidden="true" className="h-3.5 w-3.5" /></button>
                  <button type="button" disabled={saving} aria-label={`Remove ${resource.name}`} onClick={() => setRemoving(resource)} className="btn-ghost h-control-sm w-control-sm px-0"><Trash2 aria-hidden="true" className="h-3.5 w-3.5" /></button>
                </span>}
              </Cell>
            </Row>
          ))}
        </DataTable>
      )}

      {draft && (
        <Dialog open onClose={() => setDraft(null)} label={known ? 'Edit resource' : 'Add resource'}>
          <DialogContent>
            <DialogHeader><DialogTitle>{known ? 'Edit resource' : 'Add resource'}</DialogTitle><DialogClose onClick={() => setDraft(null)} /></DialogHeader>
            <form className="grid grid-cols-2 gap-x-3 gap-y-3.5 p-5" onSubmit={(e) => { e.preventDefault(); save() }}>
              <label className="col-span-2 flex flex-col gap-1.5"><span className="text-label text-muted">Name</span><input autoFocus required className="input" placeholder="users-db" value={draft.name} onChange={(e) => edit({ name: e.target.value })} /></label>
              <label className="flex flex-col gap-1.5">
                <span className="text-label text-muted">Type</span>
                <select className="select" value={draft.type} onChange={(e) => edit({ type: e.target.value as InfrastructureType })}>
                  {INFRASTRUCTURE.map((group) => <optgroup key={group.category} label={group.category}>{group.types.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</optgroup>)}
                </select>
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-label text-muted">Provider</span>
                <select className="select" value={draft.provider} onChange={(e) => edit({ provider: e.target.value })}>
                  {[...new Set([draft.provider ?? '', ...PROVIDERS])].map((provider) => <option key={provider} value={provider}>{provider || 'None'}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1.5"><span className="text-label text-muted">Region</span><input className="input" placeholder="eu-west-1" value={draft.region ?? ''} onChange={(e) => edit({ region: e.target.value })} /></label>
              <label className="flex flex-col gap-1.5"><span className="text-label text-muted">Endpoint</span><input className="input" placeholder="db.example.com:5432" value={draft.endpoint ?? ''} onChange={(e) => edit({ endpoint: e.target.value })} /></label>
              <label className="col-span-2 flex flex-col gap-1.5"><span className="text-label text-muted">Description</span><textarea rows={2} className="input h-auto py-2" value={draft.description ?? ''} onChange={(e) => edit({ description: e.target.value })} /></label>
              <div className="col-span-2 flex gap-2">
                <button type="submit" className="btn-primary" disabled={!draft.name.trim()}>{known ? 'Save' : 'Add resource'}</button>
                <button type="button" className="btn-secondary" onClick={() => setDraft(null)}>Cancel</button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
      {removing && (
        <ConfirmDialog title="Remove resource" action="Remove" onClose={() => setRemoving(null)} onConfirm={() => { onChange(resources.filter((r) => r.id !== removing.id), 'Resource removed'); setRemoving(null) }}>
          <b className="text-ink">{removing.name}</b> is removed from this sheet. The resource itself is not touched.
        </ConfirmDialog>
      )}
    </Panel>
  )
}
