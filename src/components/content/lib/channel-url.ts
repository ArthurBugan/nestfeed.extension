import type { Channel } from "@/hooks/useQuery/useGroups"
import { getChannelUrl } from "@/lib/utils"

import { parseChannelIdentity } from "./youtube"

/**
 * Link for a saved channel. YouTube channels resolve to same-origin paths
 * ("/@handle" or "/channel/UC…") so they open in place like native guide
 * entries; handles previously produced broken "/channel/@handle" URLs, and
 * channels saved without a contentType (quick-add never sent one) produced a
 * bare relative "UC…" link.
 */
export function getChannelHref(channel: Pick<Channel, "contentType" | "url" | "channelId">) {
  const value = channel.url || channel.channelId
  const isYouTube = !channel.contentType || channel.contentType === "youtube"
  if (isYouTube) {
    const { ucId, handle } = parseChannelIdentity(value)
    if (ucId) return { href: `https://www.youtube.com/channel/${ucId}`, external: false }
    if (handle) return { href: `https://www.youtube.com/${handle}`, external: false }
  }
  return { href: getChannelUrl(channel.contentType, value), external: true }
}
