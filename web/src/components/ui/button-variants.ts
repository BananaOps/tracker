import { cva } from "class-variance-authority"

// Kept out of button.tsx, which only exports components.
export const buttonVariants = cva("", {
  variants: {
    variant: {
      default: "btn-primary",
      destructive: "btn-primary border-critical bg-critical text-on-critical",
      outline: "btn-secondary",
      secondary: "btn-secondary",
      ghost: "btn-ghost",
      link: "cursor-pointer text-ink underline-offset-4 hover:underline",
    },
    size: { default: "", sm: "h-control-sm text-xs", lg: "h-10 px-6", icon: "w-control-md px-0" },
  },
  defaultVariants: { variant: "default", size: "default" },
})
