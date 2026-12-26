import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

/** Small uppercase heading used above lists in the panel. */
export function SectionLabel({
  children,
  count,
  action,
  className
}: {
  children: ReactNode
  count?: number
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex h-8 items-center justify-between gap-2 px-2",
        className
      )}>
      <h2 className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {children}
        {count !== undefined && (
          <span className="tabular rounded bg-muted px-1 py-px text-[11px] font-medium normal-case tracking-normal">
            {count}
          </span>
        )}
      </h2>
      {action}
    </div>
  )
}
