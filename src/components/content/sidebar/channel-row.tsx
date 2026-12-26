import { useMemo } from "react"

import type { Channel } from "@/hooks/useQuery/useGroups"
import { cn } from "@/lib/utils"

import { ChannelAvatar } from "../channel-avatar"
import { useYouTubeLocation } from "../hooks/use-youtube-location"
import { getChannelHref } from "../lib/channel-url"
import { isSameChannel, parseChannelIdentity } from "../lib/youtube"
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

/** A channel inside an expanded group, styled like a guide subscription entry. */
export function ChannelRow({ channel, depth = 1 }: { channel: Channel; depth?: number }) {
  const { href, external } = getChannelHref(channel)
  const current = useIsCurrentChannel(channel, external)
  return (
    <a
      href={href}
      title={channel.name}
      data-external-id={channel.id}
      aria-current={current ? "page" : undefined}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      style={rowIndent(depth)}
      className={cn(
        yt.row,
        yt.text,
        yt.hoverBg,
        yt.pressBg,
        yt.focus,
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
}
