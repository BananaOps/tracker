import * as React from "react"
import { cn } from "@/lib/utils"

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-9 w-full rounded-md border border-rule bg-surface px-3 py-2 text-sm text-ink",
          "placeholder:text-ink-2/60",
          "transition-all duration-150",
          "",
          "disabled:cursor-not-allowed disabled:opacity-50 disabled:bg-raised",
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export { Input }
