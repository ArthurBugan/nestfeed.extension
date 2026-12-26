import * as Collapsible from "@radix-ui/react-collapsible"
import { useQuery } from "@tanstack/react-query"
import { ChevronDown } from "lucide-react"

import { getGroup } from "@/hooks/useQuery/useGroups"
import { queryKeys } from "@/hooks/utils/queryKeys"
import { cn } from "@/lib/utils"

import { useContentContext } from "../content-root"
import { GroupIcon } from "../group-icon"
import type { GroupNode } from "../lib/group-tree"
import { t } from "../lib/i18n"
import { iconColor } from "../lib/icons"
import { ChannelRow } from "./channel-row"
import { requestGroupFeed } from "./guide-dom"
import { ErrorRow, SkeletonRows } from "./sidebar-states"
import { UnreadBadge } from "./unread-badge"
import { useExpandedGroups } from "./use-expanded-groups"
import { useGroupChannels } from "./use-sidebar-data"
import { useGroupUnread } from "./use-unread"
import { compactCount, rowIndent, yt } from "./yt-styles"

/**
 * Channels of a group. Normally they arrive with the groups list
 * (`include=channels`); when the API did not include them, fall back to
 * fetching just this group the first time it is opened.
 */
function useChannels(groupId: string, open: boolean, channelCount: number) {
  const listed = useGroupChannels(groupId)
  // Trust the count over an empty embedded list: the list endpoint may omit
  // some channels, and an expanded group that shows nothing looks broken.
  const fromList = listed && listed.length === 0 && channelCount > 0 ? undefined : listed
  const query = useQuery({
    queryKey: queryKeys.group(groupId),
    queryFn: () => getGroup(groupId),
    enabled: open && fromList === undefined
  })
  if (fromList !== undefined)
    return { channels: fromList, isPending: false, isError: false, retry: () => {} }
  return {
    channels: query.data?.channels ?? [],
    isPending: query.isPending,
    isError: query.isError,
    retry: () => query.refetch()
  }
}

/**
 * A group in the YouTube guide. The row opens the group's feed; the chevron
 * (shown on hover/focus, and while expanded) lists its subgroups and channels.
 */
export function GroupRow({ node, depth = 0 }: { node: GroupNode; depth?: number }) {
  const { dark } = useContentContext()
  const expanded = useExpandedGroups()
  const fromList = useGroupChannels(node.id)
  // Nothing to list inline: no sub-groups and no channels. Such a group is
  // only a link to its feed (which has its own empty state), so it gets no
  // chevron and ignores any expanded state saved earlier.
  const expandable =
    node.children.length > 0 || node.channelCount > 0 || (fromList?.length ?? 0) > 0
  const open = expandable && expanded.isOpen(node.id)
  const setOpen = (next: boolean) => expanded.setOpen(node.id, next)
  const { channels, isPending, isError, retry } = useChannels(node.id, open, node.channelCount)
  const unread = useGroupUnread(node)
  const hasUnread = unread != null && unread > 0

  const openFeed = () => {
    // Until a feed listener handles the event, the row still does something useful.
    if (!requestGroupFeed(node.id) && expandable) setOpen(!open)
  }

  const countLabel = t("sidebar_channel_count", "$1 channels", [String(node.channelCount)])

  return (
    <Collapsible.Root open={open} onOpenChange={setOpen}>
      <div className="group/row relative" title={node.name} data-group-id={node.id}>
        <button
          type="button"
          onClick={openFeed}
          style={rowIndent(depth)}
          className={cn(
            yt.row,
            "cursor-pointer",
            // Room for the count, or for the chevron when it is showing.
            open
              ? hasUnread ? "pr-[76px]" : "pr-11"
              : cn(
                  hasUnread ? "pr-12" : node.channelCount > 0 ? "pr-9" : "pr-3",
                  expandable && "group-focus-within/row:pr-11 group-hover/row:pr-11"
                ),
            yt.text,
            yt.hoverBg,
            yt.pressBg,
            yt.focus
          )}>
          <span className="grid size-6 shrink-0 place-items-center">
            <GroupIcon icon={node.icon} color={iconColor(dark)} className="size-6" />
          </span>
          <span className="min-w-0 flex-1 truncate">{node.name}</span>
        </button>

        {hasUnread && (
          <UnreadBadge
            count={unread}
            className={cn(
              "pointer-events-none absolute inset-y-0",
              open
                ? "right-11"
                : cn("right-3 transition-opacity", expandable && "group-focus-within/row:opacity-0 group-hover/row:opacity-0")
            )}
          />
        )}

        {node.channelCount > 0 && !open && !hasUnread && (
          <span
            aria-label={countLabel}
            className={cn(
              "tabular-nums pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs transition-opacity group-focus-within/row:opacity-0 group-hover/row:opacity-0",
              yt.textSecondary
            )}>
            {compactCount(node.channelCount)}
          </span>
        )}

        {expandable && (
          <Collapsible.Trigger
            aria-label={`${open ? "Collapse" : "Expand"} ${node.name}`}
            className={cn(
              yt.iconButton,
              // No translate utilities: Tailwind's @property defaults don't apply in shadow roots.
              "absolute top-1 right-1 transition-opacity",
              open
                ? "opacity-100"
                : "opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 focus-visible:opacity-100",
              yt.text,
              yt.hoverBg,
              yt.pressBg,
              yt.focus
            )}>
            <ChevronDown
              aria-hidden
              className={cn("transition-transform duration-200", open && "rotate-180")}
            />
          </Collapsible.Trigger>
        )}
      </div>

      <Collapsible.Content className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
        {node.children.map((child) => (
          <GroupRow key={child.id} node={child} depth={depth + 1} />
        ))}

        {isPending ? (
          <SkeletonRows count={2} avatar depth={depth + 1} label="Loading channels" />
        ) : isError ? (
          <ErrorRow title="Couldn't load channels" depth={depth + 1} onRetry={retry} />
        ) : channels.length > 0 ? (
          channels.map((channel) => (
            <ChannelRow key={channel.id} channel={channel} depth={depth + 1} />
          ))
        ) : null}
      </Collapsible.Content>
    </Collapsible.Root>
  )
}
