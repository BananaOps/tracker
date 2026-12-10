import { Link } from 'react-router-dom'
import { format } from 'date-fns'
import { Snowflake } from 'lucide-react'
import { useFreezes } from '../hooks/useFreezes'
import { useNow } from '../hooks/useNow'
import { periodIn, strictFirst } from '../lib/freezes'
import { getEnvironmentLabel } from '../lib/eventUtils'

/** Shown on every page while a freeze is in force. */
export default function FreezeBanner() {
  const now = useNow()
  const { data: freezes = [] } = useFreezes()
  const active = freezes.filter((freeze) => periodIn(freeze, now)).sort(strictFirst)
  const first = active[0]
  if (!first) return null
  const until = periodIn(first, now)!.end
  const where = [first.environments?.map((env) => getEnvironmentLabel(env)).join(', '), first.services?.join(', ')].filter(Boolean).join(' · ')

  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-rule-strong bg-status-run-wash px-4 py-2 text-[13px] lg:px-space-7">
      <span className="flex items-center gap-1.5 font-semibold text-status-run"><Snowflake aria-hidden="true" className="h-4 w-4" />{first.strict ? 'Strict freeze' : 'Freeze'}</span>
      <span className="min-w-0 truncate">{first.title} · <span className="text-ink-2">{where || 'Everything'}</span></span>
      <span className="text-data text-ink-2">until {format(until, 'd MMM HH:mm')}</span>
      <Link to="/freezes" className="ml-auto text-xs font-semibold text-status-run underline underline-offset-2">{active.length > 1 ? `See the ${active.length} freezes` : 'See the freeze'}</Link>
    </div>
  )
}
