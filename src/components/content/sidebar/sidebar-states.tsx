import { FolderPlus, LogIn, RotateCw, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

import { t } from "../lib/i18n"
import { yt } from "./yt-styles"

/** Placeholder rows shaped like guide entries (icon + label). */
export function SkeletonRows({
  count = 3,
  avatar = false,
  label = "Loading"
}: {
  count?: number
  avatar?: boolean
  label?: string
}) {
  return (
    <div role="status" aria-label={label} aria-busy="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex h-10 items-center gap-6 px-3">
          <span
            className={cn(
              "size-6 shrink-0 animate-pulse",
              avatar ? "rounded-full" : "rounded-md",
              yt.skeleton
            )}
          />
          <span
            className={cn("h-3 animate-pulse rounded-full", yt.skeleton)}
            style={{ width: `${70 - i * 15}%` }}
          />
        </div>
      ))}
    </div>
  )
}

/** A full-width guide row that performs an action (sign in, create, retry). */
export function ActionRow({
  icon: Icon,
  title,
  description,
  onClick
}: {
  icon: LucideIcon
  title: string
  description?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex min-h-10 w-full items-center gap-6 rounded-[10px] px-3 py-2 text-left",
        yt.hoverBg,
        yt.pressBg,
        yt.focus
      )}>
      <Icon aria-hidden className="size-6 shrink-0 p-0.5" strokeWidth={1.75} />
      <span className="min-w-0">
        <span className="block truncate text-sm">{title}</span>
        {description && (
          <span className={cn("block text-xs leading-4", yt.textSecondary)}>
            {description}
          </span>
        )}
      </span>
    </button>
  )
}

export const SignedOutRow = ({ onSignIn }: { onSignIn: () => void }) => (
  <ActionRow
    icon={LogIn}
    title={t("sidebar_unauthorized", "Sign in to Nestfeed")}
    description="See your channel groups here"
    onClick={onSignIn}
  />
)

export const EmptyGroupsRow = ({ onCreate }: { onCreate: () => void }) => (
  <ActionRow
    icon={FolderPlus}
    title="Create your first group"
    description="Organize channels into groups"
    onClick={onCreate}
  />
)

export const ErrorRow = ({
  title,
  onRetry
}: {
  title: string
  onRetry: () => void
}) => (
  <ActionRow
    icon={RotateCw}
    title={title}
    description="Click to try again"
    onClick={onRetry}
  />
)
