import { AlertCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { getMetadata } from '../lib/staticApi'

export default function StaticModeBanner() {
  const [lastUpdate, setLastUpdate] = useState<string>('')
  const isStaticMode = import.meta.env.VITE_STATIC_MODE === 'true'

  useEffect(() => {
    // Only fetch metadata if we're in static mode
    if (!isStaticMode) return
    
    const fetchMetadata = async () => {
      try {
        const metadata = await getMetadata()
        setLastUpdate(metadata.lastUpdate)
      } catch (err) {
        console.error('Failed to fetch metadata:', err)
      }
    }
    fetchMetadata()
  }, [isStaticMode])
  
  if (!isStaticMode) return null

  return (
    <div className="flex items-center justify-center gap-2 bg-now px-4 py-1.5 text-center text-[13px] font-medium text-on-now">
      <AlertCircle className="w-4 h-4" />
      <span>
        Static demo, read-only data
        {lastUpdate && ` · updated ${new Date(lastUpdate).toLocaleDateString()}`}
      </span>
    </div>
  )
}
