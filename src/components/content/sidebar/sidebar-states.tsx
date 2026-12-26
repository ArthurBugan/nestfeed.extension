import { FolderPlus, LogIn, RotateCw, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

import { rowIndent, yt } from "./yt-styles"
import { t } from "@/lib/i18n"

/** Placeholder rows shaped like guide entries (icon + label). */
export function SkeletonRows({
  count = 3,
  avatar = false,
  depth = 0,
  label = t("commonLoading")
}: {
  count?: number
  avatar?: boolean
  depth?: number
  label?: string
}) {
  return (
    <div role="status" aria-label={label} aria-busy="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} style={rowIndent(depth)} className="flex h-10 items-center gap-6 px-3">
          <span
            className={cn(
              "size-6 shrink-0 animate-pulse",
              avatar ? "rounded-full" : "rounded-md",
              yt.skeleton
            )}
          />
          <span
            className={cn("h-3.5 animate-pulse rounded-full", yt.skeleton)}
            style={{ width: `${[62, 48, 70, 40][i % 4]}%` }}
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
  depth = 0,
  onClick
}: {
  icon: LucideIcon
  title: string
  description?: string
  depth?: number
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={rowIndent(depth)}
      className={cn(
        "flex min-h-10 w-full cursor-pointer items-center gap-6 rounded-[10px] px-3 py-2 text-left",
        yt.text,
        yt.hoverBg,
        yt.pressBg,
        yt.focus
      )}>
      <Icon aria-hidden className="size-6 shrink-0" strokeWidth={1.5} />
      <span className="min-w-0">
        <span className="line-clamp-2 block text-sm leading-5">{title}</span>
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
    title={t("commonSignInToNestfeed")}
    description={t("sidebarSignedOutDescription")}
    onClick={onSignIn}
  />
)

export const EmptyGroupsRow = ({ onCreate }: { onCreate: () => void }) => (
  <ActionRow
    icon={FolderPlus}
    title={t("sidebarCreateFirstGroup")}
    description={t("sidebarCreateFirstGroupDescription")}
    onClick={onCreate}
  />
)

export const ErrorRow = ({
  title,
  depth,
  onRetry
}: {
  title: string
  depth?: number
  onRetry: () => void
}) => (
  <ActionRow
    icon={RotateCw}
    title={title}
    depth={depth}
    description={t("sidebarClickToRetry")}
    onClick={onRetry}
  />
)
