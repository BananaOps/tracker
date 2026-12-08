import { useQuery } from '@tanstack/react-query'
import { addDays, startOfDay, subDays } from 'date-fns'
import { useCan } from '@/contexts/auth'
import { eventsApi } from '@/lib/api'

// Days of history, today included: what may still affect users or be in flight.
const RECENT_DAYS = 14
// How far ahead the dashboard looks for planned events.
const UPCOMING_DAYS = 90

/**
 * The last two weeks and what is planned next. Shared by the layout (impact
 * banner, overlap count) and the dashboard under one cache key.
 */
export function useRecentEvents(refetchInterval = 60_000) {
  const enabled = useCan('event:read')
  return useQuery({
    enabled,
    queryKey: ['events', 'recent'],
    queryFn: () => {
      const now = new Date()
      return eventsApi.search({
        startDate: startOfDay(subDays(now, RECENT_DAYS - 1)).toISOString(),
        endDate: addDays(now, UPCOMING_DAYS).toISOString(),
      })
    },
    refetchInterval,
  })
}
