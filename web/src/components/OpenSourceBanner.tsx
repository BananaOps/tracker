import { useState } from 'react'
import { X } from 'lucide-react'

export default function OpenSourceBanner() {
  const [isVisible, setIsVisible] = useState(() => {
    // Vérifier si l'utilisateur a déjà fermé la bannière
    return localStorage.getItem('openSourceBannerDismissed') !== 'true'
  })

  if (!isVisible) return null

  const handleDismiss = () => {
    localStorage.setItem('openSourceBannerDismissed', 'true')
    setIsVisible(false)
  }

  return (
    <div className="flex items-center justify-center gap-3 bg-action px-4 py-1.5 text-[13px] text-on-action">
      <span>Tracker is an open source project.</span>
      <a href="https://github.com/BananaOps/tracker" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">Star it on GitHub</a>
      <button type="button" onClick={handleDismiss} aria-label="Dismiss banner" className="cursor-pointer p-0.5 hover:opacity-70"><X aria-hidden="true" className="h-4 w-4" /></button>
    </div>
  )
}
