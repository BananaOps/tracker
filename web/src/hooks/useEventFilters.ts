import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { emptyFilters, FILTER_KEYS, matchesFilters, type EventFilters, type FilterKey } from '@/lib/events'
import type { Event } from '@/types/api'

/** Event filters kept in the URL (?type=incident&status=run&q=…), so that a filtered page can be linked. */
export function useEventFilters(events: Event[]) {
  const [params, setParams] = useSearchParams()

  const filters = useMemo(() => {
    const next = emptyFilters()
    for (const key of FILTER_KEYS) next[key] = params.getAll(key)
    return next
  }, [params])
  const query = params.get('q') ?? ''

  const write = useCallback(
    (nextFilters: EventFilters, nextQuery: string) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          next.delete('q')
          if (nextQuery) next.set('q', nextQuery)
          for (const key of FILTER_KEYS) {
            next.delete(key)
            nextFilters[key].forEach((value) => next.append(key, value))
          }
          return next
        },
        { replace: true },
      ),
    [setParams],
  )

  const filtered = useMemo(() => events.filter((event) => matchesFilters(event, filters, query)), [events, filters, query])

  return {
    filters,
    query,
    filtered,
    active: !!query || FILTER_KEYS.some((key) => filters[key].length > 0),
    setQuery: (value: string) => write(filters, value),
    setFilters: (value: EventFilters) => write(value, query),
    toggle: (key: FilterKey, value: string) => {
      const selected = filters[key]
      write({ ...filters, [key]: selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value] }, query)
    },
    clear: () => write(emptyFilters(), ''),
  }
}

export type EventFilterState = ReturnType<typeof useEventFilters>
