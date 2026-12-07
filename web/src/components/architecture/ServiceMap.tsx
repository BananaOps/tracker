import { useMemo } from 'react'
import ReactFlow, { Controls, Handle, MarkerType, Position, type Edge, type Node, type NodeProps } from 'reactflow'
import 'reactflow/dist/style.css'
import { focusColumns, mapColumns, type Impact, type ServiceGraph } from '@/lib/architecture'
import { cn } from '@/lib/utils'
import { SlaStamp } from '../SlaStamp'
import { LiveDot } from '../ui/panel'

const WIDTH = 172
const HEIGHT = 64
const COLUMN = 232
const ROW = 92

type Role = 'plain' | 'selected' | 'direct' | 'cascade' | 'needed'

interface ServiceData {
  name: string
  role: Role
  owner?: string
  sla?: Parameters<typeof SlaStamp>[0]['level']
  known: boolean
  /** An incident is open on the service. */
  incident: boolean
  affected: number
  onSelect: (name: string) => void
}

const ROLE: Record<Role, string> = {
  plain: 'border-rule-strong bg-surface hover:border-ink-2',
  selected: 'border-now bg-selected outline-2 outline-now',
  direct: 'border-critical bg-impact-wash',
  cascade: 'border-dashed border-impact bg-surface',
  needed: 'border-status-run bg-surface',
}

function ServiceNode({ data }: NodeProps<ServiceData>) {
  const { name, role, owner, sla, known, incident, affected, onSelect } = data
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} className="opacity-0!" />
      <button
        type="button"
        onClick={() => onSelect(name)}
        aria-pressed={role === 'selected'}
        title={`${name}${incident ? ' · open incident' : ''}${known ? '' : ' · not in the catalog'}`}
        className={cn('nopan flex cursor-pointer flex-col justify-center gap-1 border px-2.5 text-left', ROLE[role], !known && 'border-dotted')}
        style={{ width: WIDTH, height: HEIGHT }}
      >
        <span className="flex items-center gap-2">
          {incident && <LiveDot tone="critical" />}
          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">{name}</span>
          {role === 'plain' && affected > 0 && <span title={`${affected} services fail with it`} className="text-data-sm text-impact">{affected}</span>}
        </span>
        <span className="flex items-center justify-between gap-2">
          <span className="truncate text-xs text-muted">{known ? owner || 'No owner' : 'Not in the catalog'}</span>
          {sla === 'critical' && <span className="origin-right scale-75"><SlaStamp level={sla} /></span>}
        </span>
      </button>
      <Handle type="source" position={Position.Right} isConnectable={false} className="opacity-0!" />
    </>
  )
}

function ColumnTitle({ data }: NodeProps<{ title: string; tone?: string }>) {
  return <p className={cn('whitespace-nowrap text-center text-label', data.tone ?? 'text-muted')} style={{ width: WIDTH }}>{data.title}</p>
}

const nodeTypes = { service: ServiceNode, title: ColumnTitle }

interface ServiceMapProps {
  graph: ServiceGraph
  /** How many services fail with each one. */
  radius: Map<string, number>
  selected: Impact | null
  incidents: Set<string>
  onSelect: (name: string) => void
}

/** Arrows go from a service to what it depends on. With a selection, only its neighbourhood is drawn. */
export default function ServiceMap({ graph, radius, selected, incidents, onSelect }: ServiceMapProps) {
  const { nodes, edges } = useMemo(() => {
    const { columns, center } = selected ? focusColumns(graph, selected) : { columns: mapColumns(graph), center: -1 }
    const role = new Map<string, Role>()
    selected?.needs.forEach(({ name }) => role.set(name, 'needed'))
    selected?.affected.forEach(({ name, depth }) => role.set(name, depth === 1 ? 'direct' : 'cascade'))
    if (selected) role.set(selected.name, 'selected')

    const nodes: Node[] = []
    columns.forEach((column, x) => {
      const top = (-(column.length - 1) * ROW) / 2
      const distance = x - center
      if (selected) {
        const title = distance === 0 ? 'Selected' : distance === -1 ? 'Fails directly' : distance < 0 ? 'Fails in cascade' : distance === 1 ? 'Needs' : 'Needs indirectly'
        nodes.push({ id: `title:${x}`, type: 'title', position: { x: x * COLUMN, y: top - 26 }, data: { title, tone: distance < 0 ? 'text-impact' : distance > 0 ? 'text-status-run' : undefined }, selectable: false })
      }
      column.forEach((name, y) => {
        const catalog = graph.services.get(name)
        const data: ServiceData = { name, role: role.get(name) ?? 'plain', owner: catalog?.owner, sla: catalog?.sla?.level, known: !!catalog, incident: incidents.has(name), affected: radius.get(name) ?? 0, onSelect }
        nodes.push({ id: name, type: 'service', position: { x: x * COLUMN, y: top + y * ROW }, data })
      })
    })

    // In focus, a link is on the failure side or on the needs side, never across both.
    const left = new Set(selected ? [selected.name, ...selected.affected.map((s) => s.name)] : [])
    const right = new Set(selected ? [selected.name, ...selected.needs.map((s) => s.name)] : [])
    // Links inside a column only tangle the drawing: the selection already reaches both ends.
    const columnOf = new Map(columns.flatMap((column, x) => column.map((name) => [name, x] as const)))
    const edges: Edge[] = []
    for (const column of columns.flat()) {
      for (const target of graph.needs.get(column) ?? []) {
        if (selected && columnOf.get(column)! >= columnOf.get(target)!) continue
        const failing = left.has(column) && left.has(target)
        if (selected && !failing && !(right.has(column) && right.has(target))) continue
        const color = !selected ? 'var(--muted)' : failing ? 'var(--critical)' : 'var(--status-run)'
        edges.push({
          id: `${column}→${target}`,
          source: column,
          target,
          animated: failing,
          style: { stroke: color, strokeWidth: 1.5, opacity: selected ? 1 : 0.55 },
          markerEnd: { type: MarkerType.ArrowClosed, color, width: 16, height: 16 },
        })
      }
    }
    return { nodes, edges }
  }, [graph, radius, selected, incidents, onSelect])

  return (
    <ReactFlow
      // A new selection is a new drawing: mount it again so that it fits the view.
      key={selected?.name ?? 'all'}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      nodesFocusable={false}
      edgesFocusable={false}
      elementsSelectable={false}
      fitView
      fitViewOptions={{ padding: 0.06, maxZoom: 1.1 }}
      minZoom={0.1}
      maxZoom={1.8}
    >
      <Controls showInteractive={false} />
    </ReactFlow>
  )
}
