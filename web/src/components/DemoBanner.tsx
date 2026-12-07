export default function DemoBanner() {
  // Vérifier si le mode démo est activé (runtime config ou env var)
  const isDemoMode =
    window.TRACKER_CONFIG?.demoMode ||
    import.meta.env.VITE_DEMO_MODE === 'true'

  const buyMeCoffeeUrl =
    window.TRACKER_CONFIG?.buyMeCoffeeUrl ||
    import.meta.env.VITE_BUY_ME_COFFEE_URL ||
    'https://www.buymeacoffee.com/bananaops'

  if (!isDemoMode) return null

  return (
    <div className="flex items-center justify-center gap-3 bg-now px-4 py-1.5 text-[13px] text-on-now">
      <span>This is a <strong>demo instance</strong> of Tracker.</span>
      <a href={buyMeCoffeeUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">Buy me a coffee</a>
    </div>
  )
}
