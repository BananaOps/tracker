import { useQuery } from '@tanstack/react-query'
import { useCan } from '@/contexts/auth'
import { freezesApi } from '@/lib/api'

/** Every freeze, shared by the banner, the calendar, the forms and the page. */
export function useFreezes() {
  return useQuery({ queryKey: ['freezes'], queryFn: freezesApi.list, refetchInterval: 60_000, enabled: useCan('event:read') })
}
