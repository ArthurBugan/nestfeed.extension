import * as Popover from "@radix-ui/react-popover"
import { useRef, type ReactNode } from "react"

import { useContentContext } from "../content-root"
import type { ChannelInfo } from "../lib/youtube"
import { QuickAddPanel } from "../quick-add/quick-add-panel"
import type { useQuickAdd } from "../quick-add/use-quick-add"
import { stopKeyPropagation } from "../search-field"
import { t } from "@/lib/i18n"

export type QuickAddState = ReturnType<typeof useQuickAdd>

export interface QuickAddPopoverProps {
  channel: ChannelInfo & { resolving?: boolean }
  quickAdd: QuickAddState
  open: boolean
  onOpenChange: (open: boolean) => void
  /**
   * `<Popover.Trigger asChild>…</Popover.Trigger>` for a button-owned popover,
   * or `<Popover.Anchor virtualRef={…} />` for the shared card popover.
   */
  anchor: ReactNode
  /**
   * The element that opened the popover (inside some shadow root): clicks on
   * it don't count as "outside", and focus returns to it on close.
   */
  getReturnFocus: () => HTMLElement | null
  align?: "start" | "center" | "end"
}

/**
 * The quick-add popover shared by every injection point (watch/Shorts pill,
 * channel header, search channel cards, video cards). Renders into the
 * content root's overlay so it is styled and stacks above YouTube.
 */
export function QuickAddPopover({
  channel,
  quickAdd,
  open,
  onOpenChange,
  anchor,
  getReturnFocus,
  align = "start"
}: QuickAddPopoverProps) {
  const { overlay } = useContentContext()
  const interactedOutside = useRef(false)

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) interactedOutside.current = false
        onOpenChange(next)
      }}>
      {anchor}
      {overlay && (
        <Popover.Portal container={overlay}>
          <Popover.Content
            side="bottom"
            align={align}
            sideOffset={8}
            collisionPadding={12}
            aria-label={t("cardsAddToGroups")}
            onOpenAutoFocus={(event) => event.preventDefault()}
            onInteractOutside={(event) => {
              // Events from our shadow roots reach Radix retargeted to the
              // host element, so it can't tell a click on the trigger from a
              // click outside; let the trigger's own toggle handle it.
              const path = event.detail.originalEvent.composedPath?.() ?? []
              const target = getReturnFocus()
              if (target && path.includes(target)) {
                event.preventDefault()
                return
              }
              interactedOutside.current = true
            }}
            onCloseAutoFocus={(event) => {
              // Radix would focus the shadow host; return focus to the trigger
              // unless the user clicked elsewhere on the page.
              event.preventDefault()
              if (!interactedOutside.current) getReturnFocus()?.focus({ preventScroll: true })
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
              isResolving={!!channel.resolving && !channel.channelId}
              onRetry={() => quickAdd.retry()}
              onToggle={quickAdd.toggle}
              onCreate={quickAdd.createAndAdd}
              onClose={() => onOpenChange(false)}
            />
          </Popover.Content>
        </Popover.Portal>
      )}
    </Popover.Root>
  )
}
