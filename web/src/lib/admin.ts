import { format } from 'date-fns'

/** "Never" for a missing timestamp. */
export function formatDate(iso?: string): string {
  if (!iso) return 'Never'
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : format(date, 'd MMM yyyy HH:mm')
}

export const QUERY_KEYS = {
  users: ['auth', 'users'] as const,
  teams: ['auth', 'teams'] as const,
  apiKeys: ['auth', 'api-keys'] as const,
}
