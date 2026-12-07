/** The orbit of docs/design-system/assets/logos, drawn with the tokens. */
export default function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <path d="M27 12.5A12 12 0 1 1 19.5 4.5" fill="none" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="24.5" cy="7.5" r="4" fill="var(--now)" />
      <circle cx="16" cy="16" r="3.2" fill="var(--ink)" />
    </svg>
  )
}
