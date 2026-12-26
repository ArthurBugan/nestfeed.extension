import { CircleAlert, RefreshCw } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"

/** Inline error block with an optional retry button. */
export function ErrorState({
  title,
  description,
  onRetry,
  retrying = false,
  compact = false,
  className
}: {
  title: string
  description?: string
  onRetry?: () => void
  retrying?: boolean
  compact?: boolean
  className?: string
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex gap-3 rounded-lg border border-destructive/30 bg-destructive/10",
        compact ? "items-center px-3 py-2" : "flex-col p-4",
        className
      )}>
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <CircleAlert
          className="mt-0.5 size-4 shrink-0 text-destructive"
          aria-hidden="true"
        />
        <div className="min-w-0">
          <p className="text-sm font-medium text-destructive">{title}</p>
          {description && !compact && (
            <p className="mt-0.5 text-sm text-muted-foreground break-words">
              {description}
            </p>
          )}
        </div>
      </div>
      {onRetry && (
        <Button
          type="button"
          variant="outline"
          size={compact ? "xs" : "sm"}
          className={cn(!compact && "self-start")}
          onClick={onRetry}
          disabled={retrying}>
          <RefreshCw className={cn(retrying && "animate-spin")} />
          {t("commonTryAgain")}
        </Button>
      )}
    </div>
  )
}
