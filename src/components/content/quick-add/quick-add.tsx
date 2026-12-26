import * as Popover from "@radix-ui/react-popover"
import { FolderCheck, FolderPlus } from "lucide-react"
import type { PlasmoCSUIAnchor } from "plasmo"
import { forwardRef, useRef, useState, type ComponentPropsWithoutRef } from "react"

import { useUser } from "@/hooks/useQuery/useUser"
import { cn } from "@/lib/utils"

import { useContentContext } from "../content-root"
import { useYouTubeLocation } from "../hooks/use-youtube-location"
import { YOUTUBE_FONT } from "../lib/constants"
import { getPageKind } from "../lib/youtube"
import { stopKeyPropagation } from "../search-field"
import { QuickAddPanel } from "./quick-add-panel"
import { useChannelInfo } from "./use-channel-info"
import { useQuickAdd } from "./use-quick-add"

type Variant = "watch" | "shorts"

/**
 * "Add to group" button next to the channel on watch and Shorts pages. Only
 * rendered for signed-in users on the page type its anchor belongs to: YouTube
 * keeps hidden watch/Shorts DOM around after SPA navigation, so a mounted
 * instance may outlive its page.
 */
export function QuickAdd({ anchor }: { anchor?: PlasmoCSUIAnchor }) {
  const href = useYouTubeLocation()
  const { userData, loading } = useUser()
  const scope = anchor?.element ?? null
  const variant: Variant = scope?.closest("ytd-reel-video-renderer")
    ? "shorts"
    : "watch"

  if (loading || !userData?.email || !scope) return null
  if (getPageKind() !== variant) return null

  return <QuickAddControl scope={scope} variant={variant} href={href} />
}

function QuickAddControl({
  scope,
  variant,
  href
}: {
  scope: Element
  variant: Variant
  href: string
}) {
  const { overlay } = useContentContext()
  const channel = useChannelInfo(scope, href)
  const quickAdd = useQuickAdd(channel)
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const interactedOutside = useRef(false)

  const memberGroups = quickAdd.groups.filter((group) =>
    quickAdd.memberships.has(group.id)
  )
  const label =
    memberGroups.length === 0
      ? "Add to group"
      : memberGroups.length === 1
        ? memberGroups[0].name
        : `${memberGroups.length} groups`
  const accessibleLabel =
    memberGroups.length === 0
      ? "Add channel to a Nestfeed group"
      : `In ${memberGroups.map((g) => g.name).join(", ")}. Edit groups`

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) interactedOutside.current = false
        setOpen(next)
      }}>
      <Popover.Trigger asChild>
        <TriggerButton
          ref={triggerRef}
          variant={variant}
          saved={memberGroups.length > 0}
          aria-label={accessibleLabel}
          title={accessibleLabel}>
          {label}
        </TriggerButton>
      </Popover.Trigger>

      {overlay && (
        <Popover.Portal container={overlay}>
          <Popover.Content
            side="bottom"
            align="start"
            sideOffset={8}
            collisionPadding={12}
            aria-label="Add channel to groups"
            onOpenAutoFocus={(event) => event.preventDefault()}
            onInteractOutside={(event) => {
              // Events from our shadow roots reach Radix retargeted to the
              // host element, so it can't tell a click on the trigger from a
              // click outside; let the trigger's own toggle handle it.
              const path = event.detail.originalEvent.composedPath?.() ?? []
              if (triggerRef.current && path.includes(triggerRef.current)) {
                event.preventDefault()
                return
              }
              interactedOutside.current = true
            }}
            onCloseAutoFocus={(event) => {
              // Radix would focus the shadow host; return focus to the trigger
              // unless the user clicked elsewhere on the page.
              event.preventDefault()
              if (!interactedOutside.current)
                triggerRef.current?.focus({ preventScroll: true })
            }}
            {...stopKeyPropagation}
            className="z-50 w-[340px] max-w-[calc(100vw-24px)] overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-xl outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2">
            <QuickAddPanel
              channel={channel}
              groups={quickAdd.groups}
              memberships={quickAdd.memberships}
              pending={quickAdd.pending}
              isLoading={quickAdd.isLoading}
              isError={quickAdd.isError}
              isCreating={quickAdd.isCreating}
              onRetry={() => quickAdd.retry()}
              onToggle={quickAdd.toggle}
              onCreate={quickAdd.createAndAdd}
              onClose={() => setOpen(false)}
            />
          </Popover.Content>
        </Popover.Portal>
      )}
    </Popover.Root>
  )
}

/**
 * Styled like YouTube's own pill buttons (Join / Share) so it sits naturally
 * in the owner row; over Shorts it uses the translucent overlay style.
 */
const TriggerButton = forwardRef<
  HTMLButtonElement,
  ComponentPropsWithoutRef<"button"> & { variant: Variant; saved: boolean }
>(({ variant, saved, className, children, ...props }, ref) => {
  const Icon = saved ? FolderCheck : FolderPlus
  return (
    <button
      ref={ref}
      type="button"
      style={{ fontFamily: YOUTUBE_FONT }}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-offset-1",
        variant === "watch"
          ? "ml-2 h-9 px-4 text-sm bg-[color:var(--yt-spec-badge-chip-background,rgba(0,0,0,0.05))] text-[color:var(--yt-spec-text-primary,#0f0f0f)] hover:bg-[color:var(--yt-spec-10-percent-layer,rgba(0,0,0,0.1))] focus-visible:ring-[color:var(--yt-spec-call-to-action,#065fd4)]"
          : "ml-2 h-8 px-3 text-[13px] bg-black/40 text-white backdrop-blur-sm hover:bg-black/60 focus-visible:ring-white",
        "data-[state=open]:bg-[color:var(--yt-spec-10-percent-layer,rgba(0,0,0,0.1))]",
        className
      )}
      {...props}>
      <Icon
        aria-hidden
        className={cn("size-[18px] shrink-0", saved && variant === "watch" && "text-primary")}
        strokeWidth={1.75}
      />
      <span className="max-w-[160px] truncate">{children}</span>
    </button>
  )
})
TriggerButton.displayName = "TriggerButton"
