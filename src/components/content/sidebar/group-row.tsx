import * as Collapsible from "@radix-ui/react-collapsible"
import { useQuery } from "@tanstack/react-query"
import { ChevronRight, Pencil } from "lucide-react"
import { createContext, useContext, useEffect, useState } from "react"

import { getGroup } from "@/hooks/useQuery/useGroups"
import { queryKeys } from "@/hooks/utils/queryKeys"
import { cn } from "@/lib/utils"

import { useContentContext } from "../content-root"
import { GroupIcon } from "../group-icon"
import { openDashboard } from "../lib/constants"
import type { GroupNode } from "../lib/group-tree"
import { t } from "../lib/i18n"
import { iconColor } from "../lib/icons"
import { ChannelRow } from "./channel-row"
import { ErrorRow, SkeletonRows } from "./sidebar-states"
import { yt } from "./yt-styles"

/**
 * "Expand all / collapse all" broadcast. `version` increments on every click
 * so rows react even when `open` did not change since the last broadcast.
 */
export const ExpandAllContext = createContext({ open: false, version: 0 })

/** A group in the YouTube guide: toggles open to list subgroups and channels. */
export function GroupRow({ node }: { node: GroupNode }) {
  const { dark } = useContentContext()
  const expandAll = useContext(ExpandAllContext)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (expandAll.version > 0) setOpen(expandAll.open)
  }, [expandAll.version, expandAll.open])

  // Channels are fetched lazily the first time the group is opened, then cached.
  const channelsQuery = useQuery({
    queryKey: queryKeys.group(node.id),
    queryFn: () => getGroup(node.id),
    enabled: open
  })
  const channels = channelsQuery.data?.channels ?? []

  return (
    <Collapsible.Root open={open} onOpenChange={setOpen}>
      <div className="group/row relative">
        <Collapsible.Trigger
          className={cn(
            "flex h-10 w-full cursor-pointer items-center gap-6 rounded-[10px] px-3 text-left",
            yt.text,
            yt.hoverBg,
            yt.pressBg,
            yt.focus,
            open && yt.activeBg
          )}>
          <span className="grid size-6 shrink-0 place-items-center">
            <GroupIcon icon={node.icon} color={iconColor(dark)} className="size-5" />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm">{node.name}</span>
          {node.channelCount > 0 && (
            <span
              aria-label={`${node.channelCount} channels`}
              className={cn(
                "tabular-nums text-xs transition-opacity group-focus-within/row:opacity-0 group-hover/row:opacity-0",
                yt.textSecondary
              )}>
              {node.channelCount}
            </span>
          )}
          <ChevronRight
            aria-hidden
            className={cn(
              "size-4 shrink-0 transition-transform duration-200",
              yt.textSecondary,
              open && "rotate-90"
            )}
          />
        </Collapsible.Trigger>

        <button
          type="button"
          aria-label={`Edit ${node.name}`}
          title={`Edit ${node.name}`}
          onClick={openDashboard}
          className={cn(
            "absolute top-1/2 right-8 grid size-7 -translate-y-1/2 place-items-center rounded-full opacity-0 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100 focus-visible:opacity-100",
            yt.textSecondary,
            yt.hoverBg,
            yt.focus
          )}>
          <Pencil className="size-3.5" aria-hidden />
        </button>
      </div>

      <Collapsible.Content className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
        <div className={cn("ml-6 border-l pl-1", yt.border)}>
          {node.children.map((child) => (
            <GroupRow key={child.id} node={child} />
          ))}

          {channelsQuery.isPending ? (
            <SkeletonRows count={2} avatar label="Loading channels" />
          ) : channelsQuery.isError ? (
            <ErrorRow
              title="Couldn't load channels"
              onRetry={() => channelsQuery.refetch()}
            />
          ) : channels.length > 0 ? (
            channels.map((channel) => (
              <ChannelRow key={channel.id} channel={channel} />
            ))
          ) : node.children.length === 0 ? (
            <p className={cn("flex h-10 items-center px-3 text-xs", yt.textSecondary)}>
              {t("group_item_not_found", "No channels yet")}
            </p>
          ) : null}
        </div>
      </Collapsible.Content>
    </Collapsible.Root>
  )
}
