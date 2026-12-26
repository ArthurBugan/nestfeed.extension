import { useCallback, useMemo, type ReactNode } from "react"

import type { Group } from "@/hooks/useQuery/useGroups"

import { TreeDndProvider, useTreeDnd, type LinkDrops } from "../../dnd/tree-dnd"
import type { MoveNotice } from "../../dnd/use-group-moves"
import { notifyGroupsChanged } from "../lib/events"
import { resolveHandle, type ChannelInfo } from "../lib/youtube"
import {
  CHANNEL_DRAG_MIME,
  decodeChannelDrag,
  firstUrl,
  parseYouTubeLink,
  resolveLinkChannel
} from "../lib/youtube-drop"
import { useToast } from "../toast"
import { isLinkDrag } from "./link-drag"
import { t } from "@/lib/i18n"

/**
 * Drag & drop in the YouTube guide section: the shared tree DnD (reorder,
 * nest, move/copy channels) plus link drops — video cards, channel links and
 * links dragged in from other tabs add that channel to the group.
 */
export const useGuideDnd = useTreeDnd

/** What a link drop carries: the card's channel (set on dragstart) or a URL. */
export async function channelFromDrop(data: Pick<DataTransfer, "getData">): Promise<ChannelInfo | null> {
  const fromCard = decodeChannelDrag(data.getData(CHANNEL_DRAG_MIME))
  if (fromCard?.channelName) {
    if (!fromCard.ucId && fromCard.handle) {
      const ucId = await resolveHandle(fromCard.handle)
      if (ucId) return { ...fromCard, ucId, channelId: ucId }
    }
    return fromCard
  }
  const link = parseYouTubeLink(data.getData("text/uri-list") || firstUrl(data.getData("text/plain")))
  if (!link) return fromCard
  // A card that only exposed a handle still names the channel; the URL can fill in the rest.
  return (await resolveLinkChannel(link, (url) => fetch(url, { credentials: "omit" }))) ?? fromCard
}

const LINKS: LinkDrops = {
  accepts: (types) => isLinkDrag(types),
  types: [CHANNEL_DRAG_MIME, "text/uri-list", "text/plain"],
  resolve: channelFromDrop
}

export function GuideDndProvider({
  groups,
  onDropped,
  children
}: {
  groups: readonly Group[]
  onDropped?: () => void
  children: ReactNode
}) {
  const { toast } = useToast()
  const notify = useCallback(
    (notice: MoveNotice) =>
      toast({
        variant: notice.variant,
        title: notice.title,
        description: notice.description,
        action: notice.undo ? { label: t("commonUndo"), onClick: notice.undo } : undefined
      }),
    [toast]
  )
  const links = useMemo(() => LINKS, [])
  return (
    <TreeDndProvider
      groups={groups}
      notify={notify}
      onChanged={notifyGroupsChanged}
      onDropped={onDropped}
      links={links}>
      {children}
    </TreeDndProvider>
  )
}
