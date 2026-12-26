import { useQueryClient } from "@tanstack/react-query"
import { ChevronLeft, ChevronRight, EyeOff, LayoutGrid } from "lucide-react"
import type { PlasmoCSUIAnchor } from "plasmo"
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"

import { useGroups } from "@/hooks/useQuery/useGroups"
import { useUser } from "@/hooks/useQuery/useUser"
import { cn } from "@/lib/utils"

import { useContentContext } from "../content-root"
import { GroupIcon } from "../group-icon"
import { pageBackground, ytf } from "../group-feed/feed-styles"
import { useYouTubeLocation } from "../hooks/use-youtube-location"
import { GROUPS_LIMIT, YOUTUBE_FONT } from "../lib/constants"
import { onGroupsChanged, openGroupFeed } from "../lib/events"
import { buildGroupTree, type GroupNode } from "../lib/group-tree"
import { iconColor } from "../lib/icons"
import { Tooltip, TooltipProvider } from "../tooltip"
import {
  buildGroupMatcher,
  collectGroupChannels,
  findGroupNode,
  getFeedPage,
  readSelection,
  writeSelection,
  type FeedPage
} from "./match"
import { useFeedFilter } from "./use-feed-filter"
import { t, tp } from "@/lib/i18n"

/** Page a mounted bar belongs to, from the YouTube container it sits in. */
function pageOfScope(scope: Element | null): FeedPage | null {
  if (!scope) return null
  if (scope.matches("ytd-search")) return "search"
  const subtype = scope.getAttribute("page-subtype")
  if (subtype === "subscriptions") return "subscriptions"
  if (subtype === "home") return "home"
  return null
}

/** Root groups first, each followed by its subgroups (depth-first). */
function flatten(tree: GroupNode[], depth = 0): Array<GroupNode & { depth: number }> {
  return tree.flatMap((node) => [{ ...node, depth }, ...flatten(node.children, depth + 1)])
}

/**
 * Row of group chips above a YouTube feed. Picking a group hides the cards of
 * channels outside it (subgroups included); "All" restores the feed. YouTube
 * keeps hidden browse pages alive after SPA navigation, so a bar only acts
 * while its own page is the current one.
 */
export function FeedFilterBar({ anchor }: { anchor?: PlasmoCSUIAnchor }) {
  const { dark } = useContentContext()
  const href = useYouTubeLocation()
  const queryClient = useQueryClient()
  const scope = anchor?.element?.closest("ytd-browse, ytd-search") ?? null
  const page = pageOfScope(scope)
  const active = !!page && getFeedPage(new URL(href)) === page

  const { userData } = useUser()
  const groupsQuery = useGroups({ limit: GROUPS_LIMIT, includeChannels: true })
  const tree = useMemo(() => buildGroupTree(groupsQuery.data?.data), [groupsQuery.data?.data])
  const groups = useMemo(
    () => flatten(tree).filter((node) => collectGroupChannels(node).length > 0),
    [tree]
  )

  const [selected, setSelected] = useState<string | null>(() => (page ? readSelection(page) : null))
  // Re-read the stored chip when coming back to this page.
  useEffect(() => {
    if (active && page) setSelected(readSelection(page))
  }, [active, page])

  useEffect(
    () => onGroupsChanged(() => queryClient.invalidateQueries({ queryKey: ["groups"] })),
    [queryClient]
  )

  const selectedNode = selected ? findGroupNode(tree, selected) : null
  const matcher = useMemo(
    () => (selectedNode ? buildGroupMatcher(collectGroupChannels(selectedNode)) : null),
    [selectedNode]
  )
  const hidden = useFeedFilter(scope, matcher, active)

  const select = useCallback(
    (id: string | null) => {
      setSelected(id)
      if (page) writeSelection(page, id)
    },
    [page]
  )

  if (!active || !userData || groups.length === 0) return null

  return (
    <TooltipProvider delayDuration={400}>
      <div
        style={{ ...pageBackground(dark), fontFamily: YOUTUBE_FONT }}
        className={cn("flex w-full items-center gap-3 pt-3 pb-1", ytf.text)}>
        <Tooltip label={t("filterTooltip")}>
          <span
            aria-hidden
            className={cn("grid size-8 shrink-0 place-items-center rounded-lg [&_svg]:size-[18px]", ytf.textSecondary)}>
            <LayoutGrid />
          </span>
        </Tooltip>

        <ChipScroller label={t("filterToolbarLabel")}>
          <Chip active={!selectedNode} onClick={() => select(null)}>
            {t("filterAll")}
          </Chip>
          {groups.map((group) => {
            const isActive = selectedNode?.id === group.id
            return (
              <Chip key={group.id} active={isActive} onClick={() => select(isActive ? null : group.id)}>
                <GroupIcon icon={group.icon} color={iconColor(isActive ? !dark : dark)} className="size-4" />
                <span className="max-w-[200px] truncate">{group.name}</span>
              </Chip>
            )
          })}
        </ChipScroller>

        {selectedNode && (
          <div className="flex shrink-0 items-center gap-1">
            {hidden > 0 && (
              <span
                role="status"
                aria-live="polite"
                className={cn("flex items-center gap-1.5 px-2 text-sm whitespace-nowrap", ytf.textSecondary)}>
                <EyeOff className="size-4" aria-hidden />
                {tp("filterHidden", hidden)}
              </span>
            )}
            <button
              type="button"
              onClick={() => openGroupFeed(selectedNode.id)}
              className={cn(
                "h-8 cursor-pointer rounded-full px-3 text-sm font-medium whitespace-nowrap text-(--nf-yt-cta) hover:bg-(--nf-yt-hover)",
                ytf.focus
              )}>
              {t("filterOpenGroupFeed")}
            </button>
          </div>
        )}
      </div>
    </TooltipProvider>
  )
}

/** Horizontally scrolling chip row with YouTube-style arrow buttons. */
function ChipScroller({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: false, end: false })

  const measure = useCallback(() => {
    const el = ref.current
    if (!el) return
    setEdges({
      start: el.scrollLeft > 4,
      end: el.scrollLeft + el.clientWidth < el.scrollWidth - 4
    })
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [measure])

  const scrollBy = (direction: 1 | -1) =>
    ref.current?.scrollBy({ left: direction * ref.current.clientWidth * 0.7, behavior: "smooth" })

  return (
    <div className="relative min-w-0 flex-1">
      <div
        ref={ref}
        role="toolbar"
        aria-label={label}
        onScroll={measure}
        className="flex items-center gap-3 overflow-x-auto [scrollbar-width:none]">
        {children}
      </div>
      {edges.start && <ScrollArrow side="start" onClick={() => scrollBy(-1)} />}
      {edges.end && <ScrollArrow side="end" onClick={() => scrollBy(1)} />}
    </div>
  )
}

function ScrollArrow({ side, onClick }: { side: "start" | "end"; onClick: () => void }) {
  const start = side === "start"
  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-y-0 flex items-center",
        start
          ? "left-0 bg-linear-to-r from-(--nf-yt-bg) from-60% to-transparent pr-8"
          : "right-0 bg-linear-to-l from-(--nf-yt-bg) from-60% to-transparent pl-8"
      )}>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        onClick={onClick}
        className={cn(ytf.iconButton, "pointer-events-auto size-8 [&_svg]:size-5")}>
        {start ? <ChevronLeft /> : <ChevronRight />}
      </button>
    </div>
  )
}

function Chip({
  active,
  onClick,
  children
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(ytf.chip, active ? ytf.chipActive : ytf.chipIdle, ytf.focus)}>
      {children}
    </button>
  )
}
