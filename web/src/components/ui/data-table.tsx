import type { HTMLAttributes, ReactNode, TdHTMLAttributes } from 'react'
import { Search } from 'lucide-react'
import { cn } from '@/lib/utils'

/** A ruled table. An empty title keeps a column for actions. */
export function DataTable({ columns, children }: { columns: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[13px]">
        <thead>
          <tr className="border-b border-rule">
            {columns.map((column, i) => <th key={column || i} scope="col" className="whitespace-nowrap px-4 py-2 text-label text-muted">{column || <span className="sr-only">Actions</span>}</th>)}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

export function Row({ className, onClick, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr onClick={onClick} className={cn('border-b border-rule transition-colors last:border-b-0 hover:bg-raised', onClick && 'cursor-pointer', className)} {...props} />
}

export function Cell({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('whitespace-nowrap px-4 py-2.5', className)} {...props} />
}

/** The main cell of a clickable row: a real button, for the keyboard. */
export function RowButton({ onClick, children, className }: { onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onClick() }} className={cn('block max-w-full cursor-pointer truncate text-left font-semibold text-ink', className)}>
      {children}
    </button>
  )
}

export function SearchField({ label, value, onChange, className }: { label: string; value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <label className={cn('flex h-8 w-[240px] items-center gap-2 rounded-xs border border-rule-strong bg-field px-2.5 text-muted focus-within:outline-2 focus-within:outline-focus-ring', className)}>
      <Search aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      <input aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} className="w-full min-w-0 bg-transparent text-[13px] text-ink outline-none!" />
    </label>
  )
}
