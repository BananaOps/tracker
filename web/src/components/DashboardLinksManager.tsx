import { useState } from 'react'
import { DashboardType, type DashboardLink } from '../types/api'
import { Plus, Trash2, BarChart3, Activity } from 'lucide-react'

interface DashboardLinksManagerProps {
  dashboards: DashboardLink[]
  onChange: (dashboards: DashboardLink[]) => void
}

export default function DashboardLinksManager({ 
  dashboards, 
  onChange 
}: DashboardLinksManagerProps) {
  const [newDashboard, setNewDashboard] = useState<Partial<DashboardLink>>({
    type: DashboardType.GRAFANA,
    name: '',
    url: '',
    description: ''
  })

  const addDashboard = () => {
    if (!newDashboard.name || !newDashboard.url || !newDashboard.type) return

    const dashboard: DashboardLink = {
      type: newDashboard.type,
      name: newDashboard.name,
      url: newDashboard.url,
      description: newDashboard.description || ''
    }

    onChange([...dashboards, dashboard])
    setNewDashboard({
      type: DashboardType.GRAFANA,
      name: '',
      url: '',
      description: ''
    })
  }

  const removeDashboard = (index: number) => {
    onChange(dashboards.filter((_, i) => i !== index))
  }

  const getDashboardIcon = (type: DashboardType) => {
    switch (type) {
      case DashboardType.GRAFANA:
      case DashboardType.PROMETHEUS:
      case DashboardType.KIBANA:
        return <BarChart3 className="w-4 h-4" />
      case DashboardType.DATADOG:
      case DashboardType.NEWRELIC:
      case DashboardType.DYNATRACE:
      case DashboardType.APPDYNAMICS:
        return <Activity className="w-4 h-4" />
      default:
        return <BarChart3 className="w-4 h-4" />
    }
  }

  const getDashboardColor = (type: DashboardType): string => {
    switch (type) {
      case DashboardType.GRAFANA:
        return 'bg-status-warn-wash text-status-warn border border-status-warn'
      case DashboardType.DATADOG:
        return 'bg-status-plan-wash text-status-plan border border-status-plan'
      case DashboardType.NEWRELIC:
        return 'bg-status-ok-wash text-status-ok border border-status-ok'
      case DashboardType.PROMETHEUS:
        return 'bg-status-fail-wash text-status-fail border border-status-fail'
      case DashboardType.KIBANA:
        return 'bg-status-warn-wash text-status-warn border border-status-warn'
      case DashboardType.SPLUNK:
        return 'bg-raised text-ink border border-rule-strong'
      case DashboardType.DYNATRACE:
        return 'bg-status-run-wash text-status-run border border-status-run'
      case DashboardType.APPDYNAMICS:
        return 'bg-status-run-wash text-status-run border border-status-run'
      case DashboardType.CUSTOM:
        return 'bg-status-ok-wash text-status-ok border border-status-ok'
      default:
        return 'bg-raised text-ink border border-rule-strong'
    }
  }

  const getDashboardLabel = (type: DashboardType): string => {
    switch (type) {
      case DashboardType.GRAFANA:
        return 'Grafana'
      case DashboardType.DATADOG:
        return 'Datadog'
      case DashboardType.NEWRELIC:
        return 'New Relic'
      case DashboardType.PROMETHEUS:
        return 'Prometheus'
      case DashboardType.KIBANA:
        return 'Kibana'
      case DashboardType.SPLUNK:
        return 'Splunk'
      case DashboardType.DYNATRACE:
        return 'Dynatrace'
      case DashboardType.APPDYNAMICS:
        return 'AppDynamics'
      case DashboardType.CUSTOM:
        return 'Custom'
      default:
        return 'Dashboard'
    }
  }

  const getPlaceholderUrl = (type: DashboardType): string => {
    switch (type) {
      case DashboardType.GRAFANA:
        return 'https://grafana.company.com/d/dashboard-id'
      case DashboardType.DATADOG:
        return 'https://app.datadoghq.com/dashboard/dashboard-id'
      case DashboardType.NEWRELIC:
        return 'https://one.newrelic.com/dashboards/dashboard-id'
      case DashboardType.PROMETHEUS:
        return 'https://prometheus.company.com/graph'
      case DashboardType.KIBANA:
        return 'https://kibana.company.com/app/dashboards/dashboard-id'
      case DashboardType.SPLUNK:
        return 'https://splunk.company.com/en-US/app/search/dashboard'
      case DashboardType.DYNATRACE:
        return 'https://company.dynatrace.com/ui/dashboards/dashboard-id'
      case DashboardType.APPDYNAMICS:
        return 'https://company.saas.appdynamics.com/controller/#/location=DASHBOARD'
      case DashboardType.CUSTOM:
        return 'https://monitoring.company.com/dashboard'
      default:
        return 'https://...'
    }
  }

  return (
    <div className="bg-surface border border-rule rounded-lg">
      <div className="p-6 border-b border-rule">
        <h3 className="text-lg font-semibold text-ink flex items-center space-x-2">
          <BarChart3 className="w-5 h-5" />
          <span>Dashboard Links</span>
        </h3>
        <p className="mt-1 text-sm text-ink-2">
          Add monitoring and observability dashboard links (Grafana, Datadog, New Relic, etc.)
        </p>
      </div>
      <div className="p-6 space-y-4">
        {/* Existing Dashboards */}
        {dashboards.length > 0 && (
          <div className="space-y-2">
            <label className="text-sm font-medium text-ink">Current Dashboards</label>
            <div className="space-y-2">
              {dashboards.map((dashboard, index) => (
                <div key={index} className="flex items-center justify-between p-3 border border-rule rounded-lg">
                  <div className="flex items-center space-x-3">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-xs text-xs font-medium ${getDashboardColor(dashboard.type)}`}>
                      <div className="flex items-center space-x-1">
                        {getDashboardIcon(dashboard.type)}
                        <span>{getDashboardLabel(dashboard.type)}</span>
                      </div>
                    </span>
                    <div>
                      <div className="font-medium text-sm text-ink">{dashboard.name}</div>
                      {dashboard.description && (
                        <div className="text-xs text-ink-2">{dashboard.description}</div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center space-x-2">
                    <a
                      href={dashboard.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-status-run hover:text-status-run"
                    >
                      Open
                    </a>
                    <button
                      onClick={() => removeDashboard(index)}
                      className="p-2 text-muted hover:text-status-fail hover:bg-status-fail-wash rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Add New Dashboard */}
        <div className="space-y-4 p-4 border border-dashed border-rule-strong rounded-lg">
          <label className="text-sm font-medium text-ink">Add New Dashboard</label>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label htmlFor="dashboard-type" className="block text-sm font-medium text-ink">Type</label>
              <select
                id="dashboard-type"
                value={newDashboard.type}
                onChange={(e) => setNewDashboard(prev => ({ 
                  ...prev, 
                  type: e.target.value as DashboardType,
                  url: '' // Reset URL when type changes
                }))}
                className="block w-full px-3 py-2 border border-rule-strong rounded-md"
              >
                <option value={DashboardType.GRAFANA}>Grafana</option>
                <option value={DashboardType.DATADOG}>Datadog</option>
                <option value={DashboardType.NEWRELIC}>New Relic</option>
                <option value={DashboardType.PROMETHEUS}>Prometheus</option>
                <option value={DashboardType.KIBANA}>Kibana</option>
                <option value={DashboardType.SPLUNK}>Splunk</option>
                <option value={DashboardType.DYNATRACE}>Dynatrace</option>
                <option value={DashboardType.APPDYNAMICS}>AppDynamics</option>
                <option value={DashboardType.CUSTOM}>Custom</option>
              </select>
            </div>

            <div className="space-y-2">
              <label htmlFor="dashboard-name" className="block text-sm font-medium text-ink">Name</label>
              <input
                type="text"
                id="dashboard-name"
                placeholder="e.g., Service Overview, Performance Metrics"
                value={newDashboard.name}
                onChange={(e) => setNewDashboard(prev => ({ ...prev, name: e.target.value }))}
                className="block w-full px-3 py-2 border border-rule-strong rounded-md"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="dashboard-url" className="block text-sm font-medium text-ink">URL</label>
            <input
              type="url"
              id="dashboard-url"
              placeholder={getPlaceholderUrl(newDashboard.type || DashboardType.GRAFANA)}
              value={newDashboard.url}
              onChange={(e) => setNewDashboard(prev => ({ ...prev, url: e.target.value }))}
              className="block w-full px-3 py-2 border border-rule-strong rounded-md"
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="dashboard-description" className="block text-sm font-medium text-ink">Description (Optional)</label>
            <input
              type="text"
              id="dashboard-description"
              placeholder="Brief description of this dashboard"
              value={newDashboard.description}
              onChange={(e) => setNewDashboard(prev => ({ ...prev, description: e.target.value }))}
              className="block w-full px-3 py-2 border border-rule-strong rounded-md"
            />
          </div>

          <button
            onClick={addDashboard}
            disabled={!newDashboard.name || !newDashboard.url || !newDashboard.type}
            className="w-full btn-primary flex items-center justify-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4" />
            <span>Add Dashboard</span>
          </button>
        </div>
      </div>
    </div>
  )
}
