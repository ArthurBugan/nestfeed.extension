import * as Popover from "@radix-ui/react-popover"
import { useQueryClient } from "@tanstack/react-query"
import { FolderCheck, FolderPlus } from "lucide-react"
import { forwardRef, useEffect, useRef, useState, type ComponentPropsWithoutRef } from "react"

import { cn } from "@/lib/utils"

import { YOUTUBE_FONT } from "../lib/constants"
import { onGroupsChanged } from "../lib/events"
import type { ChannelInfo } from "../lib/youtube"
import { useQuickAdd } from "../quick-add/use-quick-add"
import { badgeDescription, badgeLabel } from "./channel-index"
import { QuickAddPopover } from "./quick-add-popover"
import { t } from "@/lib/i18n"

/**
 * - watch:   owner row under the video (next to Subscribe/Join)
 * - shorts:  translucent pill over the Shorts player
 * - header:  channel page header, next to Subscribe/Join
 * - compact: search-result channel cards, next to Subscribe
 */
export type PillVariant = "watch" | "shorts" | "header" | "compact"

/**
 * Keeps a content script's own React Query cache in sync when another script
 * (sidebar, watch pill, card actions: each bundle has its own client) changes
 * group memberships.
 */
export function useGroupsChangedRefresh() {
  const queryClient = useQueryClient()
  useEffect(
    () =>
      onGroupsChanged(() => {
        queryClient.invalidateQueries({ queryKey: ["groups"] })
      }),
    [queryClient]
  )
}

/** "Add to group" pill + popover for one channel. */
export function ChannelQuickAddPill({
  channel,
  variant
}: {
  channel: ChannelInfo & { resolving?: boolean }
  variant: PillVariant
}) {
  const quickAdd = useQuickAdd(channel)
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const memberGroups = quickAdd.groups.filter((group) => quickAdd.memberships.has(group.id))
  const label = memberGroups.length === 0 ? t("commonAddToGroup") : badgeLabel(memberGroups)
  const accessibleLabel = badgeDescription(memberGroups)

  return (
    <QuickAddPopover
      channel={channel}
      quickAdd={quickAdd}
      open={open}
      onOpenChange={setOpen}
      getReturnFocus={() => triggerRef.current}
      align={variant === "compact" ? "end" : "start"}
      anchor={
        <Popover.Trigger asChild>
          <PillButton
            ref={triggerRef}
            variant={variant}
            saved={memberGroups.length > 0}
            aria-label={accessibleLabel}
            title={accessibleLabel}>
            {label}
          </PillButton>
        </Popover.Trigger>
      }
    />
  )
}

const VARIANT_CLASS: Record<PillVariant, string> = {
  watch:
    "ml-2 h-9 px-4 text-sm bg-(--nf-yt-hover) text-(--nf-yt-text) hover:bg-(--nf-yt-active) focus-visible:ring-(--nf-yt-cta) data-[state=open]:bg-(--nf-yt-active)",
  header:
    "h-9 px-4 text-sm bg-(--nf-yt-hover) text-(--nf-yt-text) hover:bg-(--nf-yt-active) focus-visible:ring-(--nf-yt-cta) data-[state=open]:bg-(--nf-yt-active)",
  compact:
    "ml-2 h-9 px-3.5 text-sm bg-(--nf-yt-hover) text-(--nf-yt-text) hover:bg-(--nf-yt-active) focus-visible:ring-(--nf-yt-cta) data-[state=open]:bg-(--nf-yt-active)",
  shorts:
    "ml-2 h-8 px-3 text-[13px] bg-black/40 text-white backdrop-blur-sm hover:bg-black/60 focus-visible:ring-white data-[state=open]:bg-black/60"
}

/**
 * Styled like YouTube's own pill buttons (Join / Share) so it sits naturally
 * next to Subscribe; over Shorts it uses the translucent overlay style.
 */
export const PillButton = forwardRef<
  HTMLButtonElement,
  ComponentPropsWithoutRef<"button"> & { variant: PillVariant; saved: boolean }
>(({ variant, saved, className, children, ...props }, ref) => {
  const Icon = saved ? FolderCheck : FolderPlus
  return (
    <button
      ref={ref}
      type="button"
      style={{ fontFamily: YOUTUBE_FONT }}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-offset-1",
        VARIANT_CLASS[variant],
        className
      )}
      {...props}>
      <Icon
        aria-hidden
        className={cn("size-[18px] shrink-0", saved && variant !== "shorts" && "text-primary")}
        strokeWidth={1.75}
      />
      <span className={cn("truncate", variant === "compact" ? "max-w-[120px]" : "max-w-[160px]")}>
        {children}
      </span>
    </button>
  )
})
PillButton.displayName = "PillButton"
