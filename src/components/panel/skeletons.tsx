import { Skeleton } from "@/components/ui/skeleton"
import { t } from "@/lib/i18n"

const WIDTHS = ["w-32", "w-24", "w-40", "w-28", "w-36", "w-20"]

export function GroupListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <ul aria-busy="true" aria-label={t("commonLoadingGroups")} className="space-y-0.5 p-2">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex h-10 items-center gap-2.5 px-2">
          <Skeleton className="size-4 rounded-sm" />
          <Skeleton className="size-7 rounded-md" />
          <Skeleton className={`h-3.5 ${WIDTHS[i % WIDTHS.length]}`} />
          <Skeleton className="ml-auto h-4 w-6" />
        </li>
      ))}
    </ul>
  )
}

export function ChannelListSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <ul aria-busy="true" aria-label={t("commonLoadingChannels")} className="space-y-0.5">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex h-8 items-center gap-2.5 px-2">
          <Skeleton className="size-5 rounded-full" />
          <Skeleton className={`h-3 ${WIDTHS[(i + 2) % WIDTHS.length]}`} />
        </li>
      ))}
    </ul>
  )
}

/** Whole-panel placeholder shown while the session is being checked. */
export function PanelSkeleton() {
  return (
    <div className="flex h-screen flex-col" aria-busy="true">
      <div className="flex h-12 items-center justify-between border-b px-3">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="size-8 rounded-full" />
      </div>
      <div className="p-3">
        <Skeleton className="h-9 w-full" />
      </div>
      <GroupListSkeleton />
    </div>
  )
}
