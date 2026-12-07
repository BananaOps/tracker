import tokens from './tokens.json'

/* Data for the design system showcase (pages/ThemeTest.tsx). */

const COLOR_GROUPS: { label: string; names: string[] }[] = [
  { label: 'Surfaces and rules', names: ['paper', 'grid', 'sidebar', 'surface', 'raised', 'selected', 'field', 'rule', 'rule-strong', 'scrim'] },
  { label: 'Ink and action', names: ['ink', 'ink-2', 'muted', 'action', 'on-action', 'focus-ring'] },
  { label: 'Now', names: ['now', 'now-text', 'on-now', 'live'] },
  { label: 'Event types', names: ['type-deployment', 'type-operation', 'type-drift', 'type-incident', 'type-rpa'] },
  { label: 'Charts', names: ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'] },
  { label: 'Alert, impact, tiers', names: ['critical', 'on-critical', 'impact', 'impact-wash', 'impact-line', 'neutral-wash', 'prod', 'on-prod'] },
  { label: 'Statuses', names: ['ok', 'warn', 'fail', 'run', 'plan'].flatMap((f) => [`status-${f}`, `status-${f}-wash`]) },
]

const grouped = new Set(COLOR_GROUPS.flatMap((g) => g.names))
const ungrouped = tokens.color.tokens.map((t) => t.name).filter((name) => !grouped.has(name))
/** Colour groups shown in the showcase; a token missing from the list above lands in "Other". */
export const colorGroups = ungrouped.length ? [...COLOR_GROUPS, { label: 'Other', names: ungrouped }] : COLOR_GROUPS

export const colorValues: Record<string, { light: string; dark: string }> = Object.fromEntries(
  tokens.color.tokens.map((t) => [t.name, t.value]),
)

// Literal class names, so that Tailwind generates them.
export const TYPE_STYLE_CLASSES: Record<string, string> = {
  'display-xl': 'text-display-xl',
  'display-lg': 'text-display-lg',
  'display': 'text-display',
  'display-sm': 'text-display-sm',
  'title': 'text-title',
  'body-strong': 'text-body-strong',
  'body': 'text-body',
  'small': 'text-small',
  'caption': 'text-caption',
  'data': 'text-data',
  'data-sm': 'text-data-sm',
  'label': 'text-label',
  'stamp': 'text-stamp',
}
