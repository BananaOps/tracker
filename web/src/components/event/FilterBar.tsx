import { useMemo, useState, type ReactNode } from 'react'
import { Check, Search } from 'lucide-react'
import type { EventFilterState } from '@/hooks/useEventFilters'
import { emptyFilters, FILTER_KEYS, FILTER_LABELS, filterValue, filterValueLabel, matchesFilters, type EventFilters, type FilterKey } from '@/lib/events'
import { EVENT_TYPES, STATUS_FAMILIES, TYPE_KEYS, type TypeKey } from '@/lib/status'
import { cn } from '@/lib/utils'
import type { Event } from '@/types/api'
import { Menu, MenuItem, MenuLabel } from '../ui/menu'
import { ViewTabs } from '../ui/panel'

const MAIN: FilterKey[] = ['type', 'status', 'environment']
const MORE: FilterKey[] = ['priority', 'service', 'owner', 'impact']
// Beyond this many values, a menu gets its own search field.
const SEARCHABLE = 10

const ORDER: Partial<Record<FilterKey, string[]>> = { type: TYPE_KEYS, status: STATUS_FAMILIES.map((f) => f.value) }

function dotColor(key: FilterKey, value: string) {
  if (key === 'type') return EVENT_TYPES[value as TypeKey]?.color
  if (key === 'status') return value === 'info' ? 'var(--muted)' : `var(--status-${value})`
  if (key === 'impact' && value === 'yes') return 'var(--critical)'
  return undefined
}

function FilterMenu({ filterKey, events, state }: { filterKey: FilterKey; events: Event[]; state: EventFilterState }) {
  const [search, setSearch] = useState('')
  const selected = state.filters[filterKey]
  const label = FILTER_LABELS[filterKey]

  // Every value present, with how many events it would keep given the other filters.
  const options = useMemo(() => {
    const counts = new Map<string, number>(selected.map((value) => [value, 0]))
    for (const event of events) {
      const value = filterValue(event, filterKey)
      if (value) counts.set(value, (counts.get(value) ?? 0) + (matchesFilters(event, state.filters, state.query, filterKey) ? 1 : 0))
    }
    const order = ORDER[filterKey]
    return [...counts].sort(([a], [b]) => (order ? order.indexOf(a) - order.indexOf(b) : a.localeCompare(b)))
  }, [events, filterKey, selected, state.filters, state.query])

  const shown = options.filter(([value]) => filterValueLabel(filterKey, value).toLowerCase().includes(search.toLowerCase()))

  return (
    <Menu
      className={cn(
        'inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xs border px-2.5 text-[13px] font-medium transition-colors hover:border-ink-2',
        selected.length ? 'border-ink-2 bg-raised text-ink' : 'border-rule-strong bg-field text-ink-2',
      )}
      label={selected.length ? `${label}: ${filterValueLabel(filterKey, selected[0])}${selected.length > 1 ? ` +${selected.length - 1}` : ''}` : label}
    >
      {() => (
        <>
          <MenuLabel>{label}</MenuLabel>
          {options.length > SEARCHABLE && (
            <input autoFocus aria-label={`Search ${label.toLowerCase()}`} className="input mb-1 h-8 shrink-0" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
          )}
          {shown.length === 0 && <p className="px-2 py-2 text-small text-muted">No value</p>}
          {shown.map(([value, count]) => {
            const on = selected.includes(value)
            const dot = dotColor(filterKey, value)
            return (
              <MenuItem key={value} selected={on} onClick={() => state.toggle(filterKey, value)}>
                <span aria-hidden="true" className={cn('flex h-4 w-4 shrink-0 items-center justify-center border-[1.5px] text-on-action', on ? 'border-action bg-action' : 'border-rule-strong')}>
                  {on && <Check className="h-3 w-3" strokeWidth={3.5} />}
                </span>
                {dot && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: dot }} />}
                <span className="min-w-0 flex-1 truncate">{filterValueLabel(filterKey, value)}</span>
                <span className="text-data-sm text-muted">{count}</span>
              </MenuItem>
            )
          })}
        </>
      )}
    </Menu>
  )
}

interface FilterBarProps {
  /** The events the menus count, before filtering. */
  events: Event[]
  state: EventFilterState
  /** Drops the type filter, on pages about one type. */
  singleType?: boolean
  /** Controls of the page, after the filters. */
  children?: ReactNode
}

export function FilterBar({ events, state, singleType, children }: FilterBarProps) {
  const [more, setMore] = useState(false)
  const showMore = more || MORE.some((key) => state.filters[key].length > 0)

  return (
    <div role="search" aria-label="Filter events" className="flex flex-wrap items-center gap-1.5">
      <label className="flex h-8 w-[210px] items-center gap-2 rounded-xs border border-rule-strong bg-field px-2.5 text-muted focus-within:outline-2 focus-within:outline-focus-ring">
        <Search aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        <input aria-label="Search events" placeholder="Title, service, description" value={state.query} onChange={(e) => state.setQuery(e.target.value)} className="w-full min-w-0 bg-transparent text-[13px] text-ink outline-none!" />
      </label>
      {(showMore ? [...MAIN, ...MORE] : MAIN).filter((key) => !singleType || key !== 'type').map((key) => <FilterMenu key={key} filterKey={key} events={events} state={state} />)}
      {!showMore && (
        <button type="button" onClick={() => setMore(true)} className="h-8 cursor-pointer border border-dashed border-rule-strong px-2.5 text-[13px] font-medium text-ink-2 hover:bg-raised hover:text-ink">+ More filters</button>
      )}
      {state.active && <button type="button" onClick={state.clear} className="btn-ghost h-8">Clear</button>}
      {children}
      <span className="ml-auto text-data-sm text-muted">{state.filtered.length} of {events.length} events</span>
    </div>
  )
}

const VIEWS: { value: string; label: string; filters: Partial<EventFilters> }[] = [
  { value: 'all', label: 'All', filters: {} },
  { value: 'prod', label: 'Production', filters: { environment: ['production'] } },
  { value: 'incidents', label: 'Open incidents', filters: { type: ['incident'], status: ['run'] } },
  { value: 'impact', label: 'User impact', filters: { impact: ['yes'] } },
]

const signature = (filters: EventFilters) => FILTER_KEYS.map((key) => [...filters[key]].sort().join(',')).join('|')

/** Ready-made filters, as tabs with their counts. */
export function EventViews({ events, state }: { events: Event[]; state: EventFilterState }) {
  const views = VIEWS.map((view) => ({ ...view, full: { ...emptyFilters(), ...view.filters } }))
  const current = views.find((view) => signature(view.full) === signature(state.filters))
  return (
    <ViewTabs
      label="Views"
      tabs={views.map((view) => ({ value: view.value, label: view.label, count: events.filter((event) => matchesFilters(event, view.full)).length }))}
      value={current?.value ?? null}
      onChange={(value) => state.setFilters(views.find((view) => view.value === value)!.full)}
    />
  )
}
