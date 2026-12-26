import * as Popover from "@radix-ui/react-popover"
import { FolderKanban, PanelLeftOpen } from "lucide-react"
import { useLayoutEffect, useMemo, useRef, useState } from "react"

import { cn } from "@/lib/utils"

import { useContentContext } from "../content-root"
import { GroupIcon } from "../group-icon"
import { YOUTUBE_FONT, openDashboard } from "../lib/constants"
import { flattenGroupTree, type GroupNode } from "../lib/group-tree"
import { iconColor } from "../lib/icons"
import { openFullGuide, readMiniGuideStyle, requestGroupFeed } from "./guide-dom"
import { REVEAL_SECTION_EVENT } from "./nestfeed-sidebar"
import { EmptyGroupsRow, ErrorRow, SignedOutRow, SkeletonRows } from "./sidebar-states"
import { UnreadBadge, unreadLabel } from "./unread-badge"
import { useSidebarData } from "./use-sidebar-data"
import { useUnreadCounts } from "./use-unread"
import { compactCount, yt } from "./yt-styles"
import { t } from "@/lib/i18n"

/** Opens the full guide and scrolls our section into view (optionally expanding a group). */
export function revealInGuide(groupId?: string) {
  openFullGuide()
  // The drawer/persistent guide renders (and remounts our section) asynchronously.
  setTimeout(
    () =>
      document.dispatchEvent(
        new CustomEvent(REVEAL_SECTION_EVENT, { detail: { groupId } })
      ),
    350
  )
}

/** Every node of the tree, parents before children (same order as flattenGroupTree). */
const allNodes = (roots: GroupNode[]): GroupNode[] =>
  roots.flatMap((node) => [node, ...allNodes(node.children)])

/** Total new videos across root groups, from stored digests only (no fetching). */
function useRailUnread() {
  const { tree } = useSidebarData()
  const counts = useUnreadCounts(tree, { refresh: false })
  let total = 0
  for (const count of counts.values()) total += count ?? 0
  return total
}

/** Mirrors how YouTube currently draws the rail: icon-only pills or icon + label tiles. */
function useRailStyle(ref: React.RefObject<HTMLElement | null>) {
  const [labels, setLabels] = useState(false)
  useLayoutEffect(() => {
    const root = ref.current?.getRootNode()
    const host = root instanceof ShadowRoot ? root.host : null
    setLabels(readMiniGuideStyle(host).labels)
  }, [ref])
  return labels
}

/**
 * Entry in YouTube's collapsed "mini guide" rail. Opens a popover listing the
 * user's groups; each opens its feed, and the footer reveals the full section.
 */
export function MiniGuideEntry() {
  const ref = useRef<HTMLButtonElement>(null)
  const labels = useRailStyle(ref)
  const [open, setOpen] = useState(false)
  const { overlay } = useContentContext()
  const label = t("sidebarHeadingShort")
  const railUnread = useRailUnread()

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          ref={ref}
          type="button"
          aria-label={railUnread > 0 ? t("sidebarRailUnread", [label, unreadLabel(railUnread)]) : label}
          title={labels ? undefined : label}
          style={{ fontFamily: YOUTUBE_FONT }}
          className={cn(
            "mx-auto flex cursor-pointer items-center justify-center",
            labels
              ? "h-[74px] w-16 flex-col gap-1.5 rounded-[10px] pt-4 pb-3.5"
              : "h-10 w-12 rounded-full",
            yt.text,
            yt.hoverBg,
            yt.pressBg,
            yt.focus,
            open && yt.activeBg
          )}>
          <span className="relative">
            <FolderKanban aria-hidden className="size-6" strokeWidth={1.5} />
            {railUnread > 0 && (
              <span
                aria-hidden
                className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-(--nf-yt-cta) ring-2 ring-[var(--yt-sys-color-baseline--base-background,var(--yt-spec-base-background,transparent))]"
              />
            )}
          </span>
          {labels && <span className="max-w-full truncate px-1 text-[10px] leading-[14px]">{label}</span>}
        </button>
      </Popover.Trigger>

      {overlay && (
        <Popover.Portal container={overlay}>
          <Popover.Content
            side="right"
            align="start"
            sideOffset={8}
            collisionPadding={12}
            aria-label={label}
            onOpenAutoFocus={(event) => event.preventDefault()}
            onCloseAutoFocus={(event) => event.preventDefault()}
            onInteractOutside={(event) => {
              // Clicks on the trigger reach Radix retargeted to our shadow host.
              const path = event.detail.originalEvent.composedPath?.() ?? []
              if (ref.current && path.includes(ref.current)) event.preventDefault()
            }}
            // Inline shadow: Tailwind's shadow-* relies on @property defaults,
            // which don't apply inside shadow roots.
            style={{ fontFamily: YOUTUBE_FONT, boxShadow: "0 4px 32px 0 rgba(0, 0, 0, 0.16)" }}
            className={cn(
              "z-50 w-[264px] max-w-[calc(100vw-24px)] overflow-hidden rounded-xl border bg-popover py-2 text-popover-foreground outline-none",
              yt.border
            )}>
            <MiniGuideGroups onDone={() => setOpen(false)} />
          </Popover.Content>
        </Popover.Portal>
      )}
    </Popover.Root>
  )
}

function MiniGuideGroups({ onDone }: { onDone: () => void }) {
  const { dark } = useContentContext()
  const data = useSidebarData()
  const groups = flattenGroupTree(data.tree)
  const nodes = useMemo(() => allNodes(data.tree), [data.tree])
  const unread = useUnreadCounts(nodes)

  const openGroup = (groupId: string) => {
    onDone()
    if (!requestGroupFeed(groupId)) revealInGuide(groupId)
  }

  return (
    <div className={cn("px-2", yt.text)}>
      <p className="flex h-9 items-center px-3 text-base font-bold">
        {t("sidebarHeading")}
      </p>
      <div className="max-h-[min(60vh,420px)] overflow-y-auto overscroll-contain">
        {data.isLoading ? (
          <SkeletonRows count={3} />
        ) : !data.signedIn ? (
          <SignedOutRow onSignIn={openDashboard} />
        ) : data.isError ? (
          <ErrorRow title={t("commonGroupsLoadError")} onRetry={data.refetch} />
        ) : groups.length === 0 ? (
          <EmptyGroupsRow onCreate={openDashboard} />
        ) : (
          groups.map((group) => (
            <button
              key={group.id}
              type="button"
              title={group.name}
              onClick={() => openGroup(group.id)}
              style={group.depth ? { paddingLeft: 12 + group.depth * 16 } : undefined}
              className={cn(yt.row, "cursor-pointer gap-4", yt.hoverBg, yt.pressBg, yt.focus)}>
              <GroupIcon icon={group.icon} color={iconColor(dark)} className="size-6" />
              <span className="min-w-0 flex-1 truncate">{group.name}</span>
              {(unread.get(group.id) ?? 0) > 0 ? (
                <UnreadBadge count={unread.get(group.id)} />
              ) : group.channelCount > 0 ? (
                <span className={cn("tabular-nums text-xs", yt.textSecondary)}>
                  {compactCount(group.channelCount)}
                </span>
              ) : null}
            </button>
          ))
        )}
      </div>
      {data.signedIn && (
        <>
          <div className={cn("mx-3 my-2 border-t", yt.border)} />
          <button
            type="button"
            onClick={() => {
              onDone()
              revealInGuide()
            }}
            className={cn(yt.row, "cursor-pointer gap-4", yt.hoverBg, yt.pressBg, yt.focus)}>
            <PanelLeftOpen aria-hidden className="size-6 shrink-0" strokeWidth={1.5} />
            <span className="truncate">{t("sidebarShowInSidebar")}</span>
          </button>
        </>
      )}
    </div>
  )
}
