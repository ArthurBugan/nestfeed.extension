import { cn } from "@/lib/utils"

export const unreadLabel = (count: number) =>
  `${count} new ${count === 1 ? "video" : "videos"} since your last visit`

/**
 * "New content" marker for a group row, after YouTube's blue dot on
 * subscriptions with new uploads, plus the count (capped at 99+).
 */
export function UnreadBadge({ count, className }: { count: number; className?: string }) {
  return (
    <span
      role="img"
      aria-label={unreadLabel(count)}
      title={unreadLabel(count)}
      className={cn(
        "flex items-center gap-1.5 text-xs leading-4 font-medium tabular-nums text-(--nf-yt-cta)",
        className
      )}>
      {count > 99 ? "99+" : count}
      <span aria-hidden className="size-1 shrink-0 rounded-full bg-(--nf-yt-cta)" />
    </span>
  )
}
