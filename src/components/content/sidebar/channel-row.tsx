import { useMemo } from "react"

import type { Channel } from "@/hooks/useQuery/useGroups"
import { cn } from "@/lib/utils"

import { ChannelAvatar } from "../channel-avatar"
import { useYouTubeLocation } from "../hooks/use-youtube-location"
import { getChannelHref } from "../lib/channel-url"
import { isSameChannel, parseChannelIdentity } from "../lib/youtube"
import { useGuideDnd } from "./guide-dnd"
import { ChannelMoveMenu } from "./row-move-menu"
import { rowIndent, yt } from "./yt-styles"

/** True when the current page is this channel (its home, videos, about…). */
function useIsCurrentChannel(channel: Channel, external: boolean) {
  const href = useYouTubeLocation()
  return useMemo(() => {
    if (external) return false
    const { pathname } = new URL(href)
    if (!/^\/(@|channel\/)/.test(pathname)) return false
    const current = parseChannelIdentity(pathname.split("/").slice(0, 3).join("/"))
    return isSameChannel(current, [channel.url, channel.channelId])
  }, [href, external, channel.url, channel.channelId])
}

/**
 * A channel inside an expanded group, styled like a guide subscription entry.
 * Inside the guide section (with its group known) it can be dragged to
 * another group, or moved/copied from its "Move…" menu.
 */
export function ChannelRow({
  channel,
  depth = 1,
  group
}: {
  channel: Channel
  depth?: number
  group?: { id: string; name: string }
}) {
  const { href, external } = getChannelHref(channel)
  const current = useIsCurrentChannel(channel, external)
  const dnd = useGuideDnd()
  const record = {
    id: channel.id,
    name: channel.name,
    channelId: channel.channelId,
    url: channel.url,
    thumbnail: channel.thumbnail,
    contentType: channel.contentType
  }
  const movable = !!dnd && !!group
  const link = (
    <a
      href={href}
      title={channel.name}
      data-external-id={channel.id}
      aria-current={current ? "page" : undefined}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      style={rowIndent(depth)}
      {...(movable ? dnd.channelDragProps(record, group) : {})}
      className={cn(
        yt.row,
        yt.text,
        yt.hoverBg,
        yt.pressBg,
        yt.focus,
        movable && "group-focus-within/row:pr-11 group-hover/row:pr-11",
        dnd?.item?.kind === "channel" && dnd.item.record.id === channel.id && "opacity-40",
        current && cn(yt.activeBg, "font-medium")
      )}>
      <ChannelAvatar
        src={channel.thumbnail}
        name={channel.name}
        className={cn("size-6", yt.skeleton, yt.textSecondary)}
      />
      <span className="min-w-0 flex-1 truncate">{channel.name}</span>
    </a>
  )
  if (!movable) return link
  return (
    <div className="group/row relative">
      {link}
      <ChannelMoveMenu channel={record} from={group} className="right-1" />
    </div>
  )
}
