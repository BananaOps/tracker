import { useState } from 'react'
import { Plus, Trash2, Package, Edit3, Check, X } from 'lucide-react'
import { CatalogType, type UsedDeliverable } from '../types/api'

interface DeliverableInfo {
  name: string
  type: CatalogType
  availableVersions?: string[]
  latestVersion?: string
  referenceVersion?: string
}

interface UsedDeliverablesManagerProps {
  usedDeliverables: UsedDeliverable[]
  onUpdate: (deliverables: UsedDeliverable[]) => void
  availableDeliverables?: DeliverableInfo[]
}

export default function UsedDeliverablesManager({ 
  usedDeliverables, 
  onUpdate, 
  availableDeliverables = [] 
}: UsedDeliverablesManagerProps) {
  const [isAdding, setIsAdding] = useState(false)
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const [newDeliverable, setNewDeliverable] = useState<UsedDeliverable>({
    name: '',
    type: CatalogType.PACKAGE,
    versionUsed: '',
    description: ''
  })

  // Get selected deliverable info from catalog
  const selectedDeliverableInfo = availableDeliverables.find(d => d.name === newDeliverable.name)
  
  // Filter deliverables by type for better UX
  const deliverablesByType = availableDeliverables.reduce((acc, deliverable) => {
    if (!acc[deliverable.type]) {
      acc[deliverable.type] = []
    }
    acc[deliverable.type].push(deliverable)
    return acc
  }, {} as Record<CatalogType, DeliverableInfo[]>)

  const handleDeliverableSelect = (deliverableName: string) => {
    const deliverableInfo = availableDeliverables.find(d => d.name === deliverableName)
    if (deliverableInfo) {
      setNewDeliverable({
        ...newDeliverable,
        name: deliverableName,
        type: deliverableInfo.type,
        versionUsed: deliverableInfo.referenceVersion || deliverableInfo.latestVersion || ''
      })
    }
  }

  const handleAdd = () => {
    if (newDeliverable.name && newDeliverable.versionUsed) {
      onUpdate([...usedDeliverables, newDeliverable])
      setNewDeliverable({
        name: '',
        type: CatalogType.PACKAGE,
        versionUsed: '',
        description: ''
      })
      setIsAdding(false)
    }
  }

  const handleEdit = (index: number, deliverable: UsedDeliverable) => {
    const updated = [...usedDeliverables]
    updated[index] = deliverable
    onUpdate(updated)
    setEditingIndex(null)
  }

  const handleRemove = (index: number) => {
    const updated = usedDeliverables.filter((_, i) => i !== index)
    onUpdate(updated)
  }

  const getTypeColor = (type: CatalogType) => {
    switch (type) {
      case CatalogType.PACKAGE:
        return 'bg-status-run-wash text-status-run'
      case CatalogType.CHART:
        return 'bg-status-plan-wash text-status-plan'
      case CatalogType.CONTAINER:
        return 'bg-status-run-wash text-status-run'
      case CatalogType.MODULE:
        return 'bg-status-ok-wash text-status-ok'
      case CatalogType.LIBRARY:
        return 'bg-status-warn-wash text-status-warn'
      default:
        return 'bg-raised text-ink'
    }
  }

  const getTypeLabel = (type: CatalogType) => {
    switch (type) {
      case CatalogType.PACKAGE:
        return 'Package'
      case CatalogType.CHART:
        return 'Chart'
      case CatalogType.CONTAINER:
        return 'Container'
      case CatalogType.MODULE:
        return 'Module'
      case CatalogType.LIBRARY:
        return 'Library'
      default:
        return 'Unknown'
    }
  }

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-ink flex items-center space-x-2">
          <Package className="w-5 h-5" />
          <span>Used Deliverables</span>
        </h3>
        <button
          onClick={() => setIsAdding(true)}
          className="btn-primary flex items-center space-x-2"
        >
          <Plus className="w-4 h-4" />
          <span>Add Deliverable</span>
        </button>
      </div>

      <p className="text-sm text-ink-2 mb-4">
        Track which packages, charts, containers, modules, and libraries are used in this project with their specific versions.
      </p>

      {/* Add New Deliverable Form */}
      {isAdding && (
        <div className="p-4 bg-surface rounded-lg border border-rule mb-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink mb-1">
                Deliverable
              </label>
              <select
                value={newDeliverable.name}
                onChange={(e) => handleDeliverableSelect(e.target.value)}
                className="input"
              >
                <option value="">Select a deliverable...</option>
                {Object.entries(deliverablesByType).map(([type, deliverables]) => (
                  <optgroup key={type} label={getTypeLabel(type as CatalogType)}>
                    {deliverables.map((deliverable) => (
                      <option key={deliverable.name} value={deliverable.name}>
                        {deliverable.name}
                        {deliverable.latestVersion && ` (latest: ${deliverable.latestVersion})`}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {newDeliverable.name && selectedDeliverableInfo && (
                <p className="text-xs text-ink-2 mt-1">
                  Type: {getTypeLabel(selectedDeliverableInfo.type)}
                  {selectedDeliverableInfo.latestVersion && ` • Latest: ${selectedDeliverableInfo.latestVersion}`}
                  {selectedDeliverableInfo.referenceVersion && ` • Reference: ${selectedDeliverableInfo.referenceVersion}`}
                </p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-ink mb-1">
                Version Used
              </label>
              {selectedDeliverableInfo?.availableVersions && selectedDeliverableInfo.availableVersions.length > 0 ? (
                <select
                  value={newDeliverable.versionUsed}
                  onChange={(e) => setNewDeliverable({ ...newDeliverable, versionUsed: e.target.value })}
                  className="input"
                >
                  <option value="">Select version...</option>
                  {selectedDeliverableInfo.referenceVersion && (
                    <option value={selectedDeliverableInfo.referenceVersion}>
                      {selectedDeliverableInfo.referenceVersion} (recommended)
                    </option>
                  )}
                  {selectedDeliverableInfo.latestVersion && 
                   selectedDeliverableInfo.latestVersion !== selectedDeliverableInfo.referenceVersion && (
                    <option value={selectedDeliverableInfo.latestVersion}>
                      {selectedDeliverableInfo.latestVersion} (latest)
                    </option>
                  )}
                  {selectedDeliverableInfo.availableVersions
                    .filter(v => v !== selectedDeliverableInfo.referenceVersion && v !== selectedDeliverableInfo.latestVersion)
                    .map((version) => (
                    <option key={version} value={version}>
                      {version}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={newDeliverable.versionUsed}
                  onChange={(e) => setNewDeliverable({ ...newDeliverable, versionUsed: e.target.value })}
                  placeholder="e.g., 18.2.0, latest, v1.2.3"
                  className="input"
                />
              )}
              {selectedDeliverableInfo?.referenceVersion && (
                <button
                  type="button"
                  onClick={() => setNewDeliverable({ ...newDeliverable, versionUsed: selectedDeliverableInfo.referenceVersion! })}
                  className="text-xs text-status-run hover:underline mt-1"
                >
                  Use recommended version ({selectedDeliverableInfo.referenceVersion})
                </button>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-ink mb-1">
                Description (Optional)
              </label>
              <input
                type="text"
                value={newDeliverable.description}
                onChange={(e) => setNewDeliverable({ ...newDeliverable, description: e.target.value })}
                placeholder="Usage context"
                className="input"
              />
            </div>
            <div className="flex items-end">
              <div className="w-full">
                <label className="block text-sm font-medium text-ink mb-1">
                  Quick Actions
                </label>
                <div className="flex space-x-2">
                  {selectedDeliverableInfo?.latestVersion && (
                    <button
                      type="button"
                      onClick={() => setNewDeliverable({ ...newDeliverable, versionUsed: selectedDeliverableInfo.latestVersion! })}
                      className="px-2 py-1 text-xs bg-status-ok-wash text-status-ok rounded-sm hover:bg-status-ok-wash transition-colors"
                    >
                      Latest
                    </button>
                  )}
                  {selectedDeliverableInfo?.referenceVersion && (
                    <button
                      type="button"
                      onClick={() => setNewDeliverable({ ...newDeliverable, versionUsed: selectedDeliverableInfo.referenceVersion! })}
                      className="px-2 py-1 text-xs bg-status-run-wash text-status-run rounded-sm hover:bg-status-run-wash transition-colors"
                    >
                      Recommended
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-end space-x-2 mt-4">
            <button
              onClick={() => {
                setIsAdding(false)
                setNewDeliverable({
                  name: '',
                  type: CatalogType.PACKAGE,
                  versionUsed: '',
                  description: ''
                })
              }}
              className="btn-secondary flex items-center space-x-2"
            >
              <X className="w-4 h-4" />
              <span>Cancel</span>
            </button>
            <button
              onClick={handleAdd}
              disabled={!newDeliverable.name || !newDeliverable.versionUsed}
              className="btn-primary flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Check className="w-4 h-4" />
              <span>Add</span>
            </button>
          </div>
        </div>
      )}

      {/* Deliverables List */}
      {usedDeliverables.length === 0 ? (
        <div className="text-center py-8">
          <Package className="w-12 h-12 text-muted mx-auto mb-3" />
          <p className="text-sm text-ink-2">
            No deliverables tracked yet
          </p>
          <p className="text-xs text-muted mt-1">
            Add packages, charts, containers, modules, or libraries used in this project
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {usedDeliverables.map((deliverable, index) => (
            <DeliverableItem
              key={index}
              deliverable={deliverable}
              index={index}
              isEditing={editingIndex === index}
              onEdit={(updated) => handleEdit(index, updated)}
              onStartEdit={() => setEditingIndex(index)}
              onCancelEdit={() => setEditingIndex(null)}
              onRemove={() => handleRemove(index)}
              availableDeliverables={availableDeliverables}
              getTypeColor={getTypeColor}
              getTypeLabel={getTypeLabel}
            />
          ))}
        </div>
      )}
    </div>
  )
}

interface DeliverableItemProps {
  deliverable: UsedDeliverable
  index: number
  isEditing: boolean
  onEdit: (deliverable: UsedDeliverable) => void
  onStartEdit: () => void
  onCancelEdit: () => void
  onRemove: () => void
  availableDeliverables: DeliverableInfo[]
  getTypeColor: (type: CatalogType) => string
  getTypeLabel: (type: CatalogType) => string
}

function DeliverableItem({
  deliverable,
  isEditing,
  onEdit,
  onStartEdit,
  onCancelEdit,
  onRemove,
  availableDeliverables,
  getTypeColor,
  getTypeLabel
}: DeliverableItemProps) {
  const [editForm, setEditForm] = useState<UsedDeliverable>(deliverable)

  // Get selected deliverable info from catalog for editing
  const selectedDeliverableInfo = availableDeliverables.find(d => d.name === editForm.name)
  
  // Filter deliverables by type for better UX
  const deliverablesByType = availableDeliverables.reduce((acc, deliverable) => {
    if (!acc[deliverable.type]) {
      acc[deliverable.type] = []
    }
    acc[deliverable.type].push(deliverable)
    return acc
  }, {} as Record<CatalogType, DeliverableInfo[]>)

  const handleDeliverableSelect = (deliverableName: string) => {
    const deliverableInfo = availableDeliverables.find(d => d.name === deliverableName)
    if (deliverableInfo) {
      setEditForm({
        ...editForm,
        name: deliverableName,
        type: deliverableInfo.type,
        versionUsed: deliverableInfo.referenceVersion || deliverableInfo.latestVersion || editForm.versionUsed
      })
    }
  }

  const handleSave = () => {
    if (editForm.name && editForm.versionUsed) {
      onEdit(editForm)
    }
  }

  if (isEditing) {
    return (
      <div className="p-4 bg-status-run-wash rounded-lg border border-status-run">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-ink mb-1">
              Deliverable
            </label>
            <select
              value={editForm.name}
              onChange={(e) => handleDeliverableSelect(e.target.value)}
              className="input"
            >
              <option value="">Select a deliverable...</option>
              {Object.entries(deliverablesByType).map(([type, deliverables]) => (
                <optgroup key={type} label={getTypeLabel(type as CatalogType)}>
                  {deliverables.map((deliverable) => (
                    <option key={deliverable.name} value={deliverable.name}>
                      {deliverable.name}
                      {deliverable.latestVersion && ` (latest: ${deliverable.latestVersion})`}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {editForm.name && selectedDeliverableInfo && (
              <p className="text-xs text-ink-2 mt-1">
                Type: {getTypeLabel(selectedDeliverableInfo.type)}
                {selectedDeliverableInfo.latestVersion && ` • Latest: ${selectedDeliverableInfo.latestVersion}`}
                {selectedDeliverableInfo.referenceVersion && ` • Reference: ${selectedDeliverableInfo.referenceVersion}`}
              </p>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-ink mb-1">
              Version Used
            </label>
            {selectedDeliverableInfo?.availableVersions && selectedDeliverableInfo.availableVersions.length > 0 ? (
              <select
                value={editForm.versionUsed}
                onChange={(e) => setEditForm({ ...editForm, versionUsed: e.target.value })}
                className="input"
              >
                <option value="">Select version...</option>
                {selectedDeliverableInfo.referenceVersion && (
                  <option value={selectedDeliverableInfo.referenceVersion}>
                    {selectedDeliverableInfo.referenceVersion} (recommended)
                  </option>
                )}
                {selectedDeliverableInfo.latestVersion && 
                 selectedDeliverableInfo.latestVersion !== selectedDeliverableInfo.referenceVersion && (
                  <option value={selectedDeliverableInfo.latestVersion}>
                    {selectedDeliverableInfo.latestVersion} (latest)
                  </option>
                )}
                {selectedDeliverableInfo.availableVersions
                  .filter(v => v !== selectedDeliverableInfo.referenceVersion && v !== selectedDeliverableInfo.latestVersion)
                  .map((version) => (
                  <option key={version} value={version}>
                    {version}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={editForm.versionUsed}
                onChange={(e) => setEditForm({ ...editForm, versionUsed: e.target.value })}
                placeholder="e.g., 18.2.0, latest, v1.2.3"
                className="input"
              />
            )}
            <div className="flex space-x-2 mt-1">
              {selectedDeliverableInfo?.latestVersion && (
                <button
                  type="button"
                  onClick={() => setEditForm({ ...editForm, versionUsed: selectedDeliverableInfo.latestVersion! })}
                  className="text-xs text-status-ok hover:underline"
                >
                  Use latest ({selectedDeliverableInfo.latestVersion})
                </button>
              )}
              {selectedDeliverableInfo?.referenceVersion && (
                <button
                  type="button"
                  onClick={() => setEditForm({ ...editForm, versionUsed: selectedDeliverableInfo.referenceVersion! })}
                  className="text-xs text-status-run hover:underline"
                >
                  Use recommended ({selectedDeliverableInfo.referenceVersion})
                </button>
              )}
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-ink mb-1">
              Description
            </label>
            <input
              type="text"
              value={editForm.description || ''}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
              placeholder="Usage context"
              className="input"
            />
          </div>
        </div>
        <div className="flex items-center justify-end space-x-2 mt-4">
          <button
            onClick={onCancelEdit}
            className="btn-secondary flex items-center space-x-2"
          >
            <X className="w-4 h-4" />
            <span>Cancel</span>
          </button>
          <button
            onClick={handleSave}
            disabled={!editForm.name || !editForm.versionUsed}
            className="btn-primary flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Check className="w-4 h-4" />
            <span>Save</span>
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex items-center justify-between p-4 bg-surface rounded-lg border border-rule hover:bg-raised transition-colors">
      <div className="flex items-center space-x-4 flex-1">
        <div className="flex-1">
          <div className="flex items-center space-x-3 mb-1">
            <span className="font-medium text-ink">
              {deliverable.name}
            </span>
            <span className={`inline-flex items-center px-2 py-1 text-xs font-medium rounded-xs ${getTypeColor(deliverable.type)}`}>
              {getTypeLabel(deliverable.type)}
            </span>
            <span className="inline-flex items-center px-2 py-1 text-xs font-medium rounded-xs bg-raised text-ink">
              v{deliverable.versionUsed}
            </span>
          </div>
          {deliverable.description && (
            <p className="text-sm text-ink-2">
              {deliverable.description}
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center space-x-2">
        <button
          onClick={onStartEdit}
          className="p-2 text-muted hover:text-status-run hover:bg-status-run-wash rounded-lg transition-colors"
          title="Edit deliverable"
        >
          <Edit3 className="w-4 h-4" />
        </button>
        <button
          onClick={onRemove}
          className="p-2 text-muted hover:text-status-fail hover:bg-status-fail-wash rounded-lg transition-colors"
          title="Remove deliverable"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}
