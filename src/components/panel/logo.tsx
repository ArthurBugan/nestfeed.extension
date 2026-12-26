import { cn } from "@/lib/utils"

/**
 * Nestfeed mark (same artwork as nestfeed.app): a rounded tile holding three
 * stacked "feed" rows nesting under one another, drawn with theme tokens.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cn("size-6 shrink-0", className)}>
      <rect width="24" height="24" rx="6" className="fill-primary" />
      <g className="fill-primary-foreground">
        <rect x="5.5" y="6" width="13" height="2.6" rx="1.3" />
        <rect x="8.5" y="10.7" width="10" height="2.6" rx="1.3" opacity="0.85" />
        <rect x="11.5" y="15.4" width="7" height="2.6" rx="1.3" opacity="0.7" />
        <circle cx="6.8" cy="12" r="1.3" opacity="0.85" />
        <circle cx="9.8" cy="16.7" r="1.3" opacity="0.7" />
      </g>
    </svg>
  )
}

export function Logo({
  className,
  markClassName,
  showWordmark = true
}: {
  className?: string
  markClassName?: string
  showWordmark?: boolean
}) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark className={markClassName} />
      {showWordmark && (
        <span className="text-[15px] font-semibold tracking-tight text-foreground">
          Nestfeed
        </span>
      )}
    </span>
  )
}
