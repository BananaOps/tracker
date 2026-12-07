import { ChevronLeft, ChevronRight } from 'lucide-react'

/** Previous, today, next. */
export function PeriodNav({ onPrevious, onToday, onNext }: { onPrevious: () => void; onToday: () => void; onNext: () => void }) {
  return (
    <div className="flex items-center gap-1">
      <button type="button" aria-label="Previous period" onClick={onPrevious} className="btn-secondary h-control-sm w-control-sm px-0"><ChevronLeft aria-hidden="true" className="h-4 w-4" /></button>
      <button type="button" onClick={onToday} className="btn-secondary h-control-sm px-2.5 text-xs font-semibold">Today</button>
      <button type="button" aria-label="Next period" onClick={onNext} className="btn-secondary h-control-sm w-control-sm px-0"><ChevronRight aria-hidden="true" className="h-4 w-4" /></button>
    </div>
  )
}
