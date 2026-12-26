import type { Channel } from "@/hooks/useQuery/useGroups"
import { cn } from "@/lib/utils"

import { ChannelAvatar } from "../channel-avatar"
import { getChannelHref } from "../lib/channel-url"
import { yt } from "./yt-styles"

/** A channel inside an expanded group, styled like a guide subscription entry. */
export function ChannelRow({ channel }: { channel: Channel }) {
  const { href, external } = getChannelHref(channel)
  return (
    <a
      href={href}
      title={channel.name}
      data-external-id={channel.id}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={cn(
        "flex h-10 items-center gap-6 rounded-[10px] px-3 text-sm no-underline",
        yt.text,
        yt.hoverBg,
        yt.pressBg,
        yt.focus
      )}>
      <ChannelAvatar
        src={channel.thumbnail}
        name={channel.name}
        className={cn("size-6", yt.skeleton)}
      />
      <span className="min-w-0 flex-1 truncate">{channel.name}</span>
    </a>
  )
}
