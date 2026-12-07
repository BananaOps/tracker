import { SLALevel } from '../types/api'
import { Stamp } from './event/Stamps'

const LEVELS: Partial<Record<SLALevel, [label: string, className: string]>> = {
  [SLALevel.CRITICAL]: ['Critical', 'border-critical bg-critical text-on-critical'],
  [SLALevel.HIGH]: ['High', 'border-impact-line bg-impact-wash text-impact'],
  [SLALevel.MEDIUM]: ['Medium', 'border-neutral-wash bg-neutral-wash text-ink'],
  [SLALevel.LOW]: ['Low', 'border-rule-strong text-ink-2'],
}

/** SLA level, with the weights of the priority stamps. */
export function SlaStamp({ level }: { level?: SLALevel }) {
  const entry = level && LEVELS[level]
  return entry ? <Stamp className={entry[1]}>{entry[0]}</Stamp> : <span className="text-muted">—</span>
}
