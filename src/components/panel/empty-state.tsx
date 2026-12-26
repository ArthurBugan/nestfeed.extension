import type { ElementType, ReactNode } from "react"

import { cn } from "@/lib/utils"

/** Centered empty / zero-data state (mirrors nestfeed.app's EmptyState). */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className
}: {
  icon?: ElementType<{ className?: string }>
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center px-6 py-10 text-center",
        className
      )}>
      {Icon && (
        <div className="mb-4 grid size-10 place-items-center rounded-lg border bg-card text-muted-foreground shadow-xs">
          <Icon className="size-5" />
        </div>
      )}
      <h3 className="text-sm font-semibold">{title}</h3>
      {description && (
        <p className="mt-1 max-w-[18rem] text-sm text-muted-foreground text-pretty">
          {description}
        </p>
      )}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  )
}
