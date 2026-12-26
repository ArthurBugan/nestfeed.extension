import * as Collapsible from "@radix-ui/react-collapsible"
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ChevronUp,
  MousePointerClick,
  Plus,
  Settings2
} from "lucide-react"
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from "react"

import { cn } from "@/lib/utils"

import { YOUTUBE_FONT, openDashboard } from "../lib/constants"
import { flattenGroupTree } from "../lib/group-tree"
import { Tooltip, TooltipProvider } from "../tooltip"
import { GroupRow } from "./group-row"
import { GuideDndProvider } from "./guide-dnd"
import { sectionDividers } from "./guide-dom"
import { EmptyGroupsRow, ErrorRow, SignedOutRow, SkeletonRows } from "./sidebar-states"
import { isLinkDrag, useLinkDragActive } from "./link-drag"
import { ExpandedGroupsContext, useExpandedGroupsState } from "./use-expanded-groups"
import { ChannelsContext, useSidebarData } from "./use-sidebar-data"
import { yt } from "./yt-styles"
import { t, tp } from "@/lib/i18n"

const OPEN_STORAGE_KEY = "nestfeed:sidebar-open"
/** Root groups shown before "Show more", like YouTube's Subscriptions list. */
export const VISIBLE_GROUPS = 7
/** Fired by the mini-guide entry to reveal the section once the full guide opens. */
export const REVEAL_SECTION_EVENT = "nestfeed:sidebar-reveal"

function usePersistentOpen(defaultOpen = true) {
  const [open, setOpen] = useState(() => {
    try {
      const stored = localStorage.getItem(OPEN_STORAGE_KEY)
      return stored === null ? defaultOpen : stored === "1"
    } catch {
      return defaultOpen
    }
  })
  const update = useCallback((next: boolean) => {
    setOpen(next)
    try {
      localStorage.setItem(OPEN_STORAGE_KEY, next ? "1" : "0")
    } catch {
      // Storage can be unavailable (privacy modes); the state still works.
    }
  }, [])
  return [open, update] as const
}

/**
 * Dividers above/below the section so it reads as its own guide section,
 * without doubling a line YouTube already draws on a neighbour. Recomputed
 * when YouTube adds or removes sibling sections (sign-in, guide re-render).
 */
function useSectionDividers(ref: React.RefObject<HTMLElement | null>) {
  const [dividers, setDividers] = useState({ top: true, bottom: false })
  useLayoutEffect(() => {
    const root = ref.current?.getRootNode()
    const host = root instanceof ShadowRoot ? root.host : null
    if (!host?.parentElement) return
    const update = () =>
      setDividers((prev) => {
        const next = sectionDividers(host)
        return prev.top === next.top && prev.bottom === next.bottom ? prev : next
      })
    update()
    const observer = new MutationObserver(update)
    observer.observe(host.parentElement, { childList: true })
    return () => observer.disconnect()
  }, [ref])
  return dividers
}

/** The groups section injected into YouTube's left guide. */
export function NestfeedSidebar() {
  const headingId = useId()
  const sectionRef = useRef<HTMLElement>(null)
  const data = useSidebarData()
  const expanded = useExpandedGroupsState()
  const [storedOpen, setOpen] = usePersistentOpen()
  const [storedShowAll, setShowAll] = useState(false)
  // While a YouTube link (video card, channel, link from another tab) is
  // dragged, the section opens with every group showing, as a drop target.
  const linkDrag = useLinkDragActive() && data.signedIn && data.tree.length > 0
  const open = storedOpen || linkDrag
  const showAll = storedShowAll || linkDrag
  const dividers = useSectionDividers(sectionRef)

  const flat = flattenGroupTree(data.tree)
  const allIds = flat.map((group) => group.id)

  // Latest values for the long-lived reveal listener.
  const latest = useRef({ flat, expanded })
  latest.current = { flat, expanded }

  useEffect(() => {
    const reveal = (event: Event) => {
      setOpen(true)
      const groupId = (event as CustomEvent<{ groupId?: string }>).detail?.groupId
      if (groupId) {
        // Expand the group and every ancestor so it is actually visible.
        const { flat, expanded } = latest.current
        const byId = new Map(flat.map((group) => [group.id, group]))
        for (let id: string | null = groupId; id && byId.has(id); id = byId.get(id).parentId)
          expanded.setOpen(id, true)
        setShowAll(true)
      }
      setTimeout(() => {
        const target = groupId
          ? sectionRef.current?.querySelector(`[data-group-id="${CSS.escape(groupId)}"]`)
          : sectionRef.current
        target?.scrollIntoView({ block: "nearest", behavior: "smooth" })
      }, 250)
    }
    document.addEventListener(REVEAL_SECTION_EVENT, reveal)
    return () => document.removeEventListener(REVEAL_SECTION_EVENT, reveal)
  }, [setOpen])

  const allExpanded = allIds.length > 0 && allIds.every(expanded.isOpen)
  const toggleAll = () => {
    if (!open) setOpen(true)
    expanded.setAll(allExpanded ? [] : allIds)
    if (!allExpanded) setShowAll(true)
  }

  const visible = showAll ? data.tree : data.tree.slice(0, VISIBLE_GROUPS)
  const hidden = data.tree.length - visible.length

  return (
    <TooltipProvider delayDuration={400}>
      <section
        ref={sectionRef}
        aria-labelledby={headingId}
        onDragOver={(event) => {
          // Dropping a link between rows would make the browser navigate to it.
          if (!isLinkDrag(event.dataTransfer.types)) return
          event.preventDefault()
          event.dataTransfer.dropEffect = "none"
        }}
        onDrop={(event) => {
          if (isLinkDrag(event.dataTransfer.types)) event.preventDefault()
        }}
        style={{ fontFamily: YOUTUBE_FONT }}
        className={cn(
          "w-full p-3",
          dividers.top && "border-t",
          dividers.bottom && "border-b",
          linkDrag && "rounded-xl outline-2 -outline-offset-2 outline-dashed outline-(--nf-yt-cta)",
          yt.border,
          yt.text
        )}>
        <Collapsible.Root open={open} onOpenChange={setOpen}>
          <div className="group/head flex h-10 items-center gap-0.5">
            <Collapsible.Trigger
              className={cn(
                "flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[10px] px-3 text-left",
                yt.hoverBg,
                yt.pressBg,
                yt.focus
              )}>
              <span
                id={headingId}
                className={cn("truncate text-base leading-[22px] font-bold", linkDrag && "shrink-0")}>
                {t("sidebarHeading")}
              </span>
              {linkDrag && (
                // In the heading, not above the rows: the rows must not move under the pointer.
                <span
                  data-drop-hint=""
                  className="flex min-w-0 items-center gap-1 text-xs font-medium text-(--nf-yt-cta)">
                  <MousePointerClick aria-hidden className="size-4 shrink-0" />
                  <span className="truncate">{t("sidebarDropHint")}</span>
                </span>
              )}
              <ChevronRight
                aria-hidden
                className={cn(
                  "size-5 shrink-0 transition-transform duration-200",
                  open && "rotate-90"
                )}
              />
            </Collapsible.Trigger>

            {data.signedIn && !linkDrag && (
              // Collapsed until hover/focus so the (localized) heading gets the full width.
              <div className="flex max-w-0 items-center overflow-hidden opacity-0 transition-opacity group-focus-within/head:max-w-40 group-focus-within/head:opacity-100 group-hover/head:max-w-40 group-hover/head:opacity-100">
                {data.total > 0 && (
                  <HeaderButton
                    label={allExpanded ? t("panelCollapseAllGroups") : t("sidebarExpandAll")}
                    onClick={toggleAll}>
                    {allExpanded ? <ChevronsDownUp /> : <ChevronsUpDown />}
                  </HeaderButton>
                )}
                <HeaderButton label={t("commonManageGroups")} onClick={openDashboard}>
                  <Settings2 />
                </HeaderButton>
                <HeaderButton label={t("commonCreateGroup")} onClick={openDashboard}>
                  <Plus />
                </HeaderButton>
              </div>
            )}
          </div>

          <Collapsible.Content className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
            {data.isLoading ? (
              <SkeletonRows count={4} label={t("commonLoadingGroups")} />
            ) : !data.signedIn ? (
              <SignedOutRow onSignIn={openDashboard} />
            ) : data.isError ? (
              <ErrorRow title={t("commonGroupsLoadError")} onRetry={data.refetch} />
            ) : data.tree.length === 0 ? (
              <EmptyGroupsRow onCreate={openDashboard} />
            ) : (
              <ChannelsContext.Provider value={data.channelsById}>
                <ExpandedGroupsContext.Provider value={expanded}>
                  <GuideDndProvider groups={data.groups} onDropped={() => setOpen(true)}>
                    {visible.map((node) => (
                      <GroupRow key={node.id} node={node} />
                    ))}
                  </GuideDndProvider>
                </ExpandedGroupsContext.Provider>
                {(hidden > 0 || showAll) && data.tree.length > VISIBLE_GROUPS && (
                  <button
                    type="button"
                    onClick={() => setShowAll(!showAll)}
                    className={cn(
                      yt.row,
                      "cursor-pointer",
                      yt.hoverBg,
                      yt.pressBg,
                      yt.focus
                    )}>
                    <span className="grid size-6 shrink-0 place-items-center">
                      {showAll ? <ChevronUp className="size-6" strokeWidth={1.5} /> : <ChevronDown className="size-6" strokeWidth={1.5} />}
                    </span>
                    <span className="truncate">
                      {showAll ? t("sidebarShowFewer") : tp("sidebarShowMore", hidden)}
                    </span>
                  </button>
                )}
              </ChannelsContext.Provider>
            )}
          </Collapsible.Content>
        </Collapsible.Root>
      </section>
    </TooltipProvider>
  )
}

function HeaderButton({
  label,
  onClick,
  children
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip label={label}>
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className={cn(yt.iconButton, yt.hoverBg, yt.pressBg, yt.focus)}>
        {children}
      </button>
    </Tooltip>
  )
}
