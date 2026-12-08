import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import type { Catalog } from '@/types/api'
import { Stamp } from '../event/Stamps'
import ConfirmDialog from '../ui/confirm-dialog'
import { EmptyState, Panel } from '../ui/panel'

interface VersionListProps {
  catalog: Catalog
  saving: boolean
  readOnly?: boolean
  onChange: (versions: string[], latest?: string, reference?: string) => void
}

/** Published versions of a deliverable: the latest one, and the reference projects should use. */
export default function VersionList({ catalog, saving, readOnly, onChange }: VersionListProps) {
  const { latestVersion: latest, referenceVersion: reference } = catalog
  const [value, setValue] = useState('')
  const [removing, setRemoving] = useState<string | null>(null)
  const byVersion = (a: string, b: string) => b.localeCompare(a, undefined, { numeric: true })
  const versions = [...(catalog.availableVersions ?? [])].sort(byVersion)
  const version = value.trim()

  return (
    <Panel
      title="Versions"
      aside={readOnly ? undefined : (
        <form className="ml-auto flex gap-1.5" onSubmit={(e) => { e.preventDefault(); onChange([...versions, version].sort(byVersion), latest, reference); setValue('') }}>
          <input aria-label="New version" className="input h-control-sm w-32" placeholder="1.2.0" value={value} onChange={(e) => setValue(e.target.value)} />
          <button type="submit" className="btn-secondary h-control-sm text-xs" disabled={saving || !version || versions.includes(version)}>Add</button>
        </form>
      )}
    >
      {versions.length === 0 && <EmptyState title="No version">Add the published versions to follow which one projects should use.</EmptyState>}
      <ul>
        {versions.map((item) => (
          <li key={item} className="flex items-center gap-2 border-b border-rule px-4 py-2 last:border-b-0">
            <span className="font-mono text-[13px]">{item}</span>
            {item === latest && <Stamp className="bg-status-run-wash text-status-run">Latest</Stamp>}
            {item === reference && <Stamp className="bg-status-ok-wash text-status-ok">Reference</Stamp>}
            {!readOnly && <span className="ml-auto flex gap-1">
              {item !== latest && <button type="button" disabled={saving} onClick={() => onChange(versions, item, reference)} className="btn-ghost h-control-sm text-xs">Set as latest</button>}
              {item !== reference && <button type="button" disabled={saving} onClick={() => onChange(versions, latest, item)} className="btn-ghost h-control-sm text-xs">Set as reference</button>}
              <button type="button" disabled={saving} aria-label={`Remove ${item}`} onClick={() => setRemoving(item)} className="btn-ghost h-control-sm w-control-sm px-0"><Trash2 aria-hidden="true" className="h-3.5 w-3.5" /></button>
            </span>}
          </li>
        ))}
      </ul>
      {removing && (
        <ConfirmDialog
          title="Remove version"
          action="Remove"
          onClose={() => setRemoving(null)}
          onConfirm={() => {
            onChange(versions.filter((v) => v !== removing), latest === removing ? undefined : latest, reference === removing ? undefined : reference)
            setRemoving(null)
          }}
        >
          Version <b className="text-ink">{removing}</b> of {catalog.name} is removed from the list.
        </ConfirmDialog>
      )}
    </Panel>
  )
}
