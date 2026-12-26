import type { Channel } from "@/hooks/useQuery/useGroups"
import { getChannelUrl } from "@/lib/utils"

type ChannelLike = Pick<Channel, "contentType" | "url" | "channelId">

const YOUTUBE_HOST = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i

function httpUrl(value: string | undefined | null): URL | null {
  if (!value || !/^https?:\/\//i.test(value.trim())) return null
  try {
    return new URL(value.trim())
  } catch {
    return null
  }
}

/**
 * True for a group entry that is not a YouTube channel: a page saved with
 * "Save this page to a group" (contentType "website") or a channel of another
 * platform. Records saved without a contentType (quick-add never sent one) are
 * YouTube channels, unless their link plainly points to another site.
 */
export function isCustomLink(channel: ChannelLike): boolean {
  const type = channel.contentType?.trim().toLowerCase()
  if (type) return type !== "youtube"
  const url = httpUrl(channel.url) ?? httpUrl(channel.channelId)
  return !!url && !YOUTUBE_HOST.test(url.hostname)
}

/** The inverse of isCustomLink: the entries a YouTube feed can be built from. */
export const isYouTubeChannel = (channel: ChannelLike) => !isCustomLink(channel)

export interface CustomLink {
  id: string
  name: string
  href: string
  /** Host without "www.", for display. Empty when the link is not a web URL. */
  domain: string
  /** Image candidates, best first: the saved thumbnail, then the site's /favicon.ico. */
  icons: string[]
}

const isImageSource = (value?: string | null): value is string =>
  !!value && /^(https?:\/\/|data:image\/)/i.test(value.trim())

/** Display data for a custom link, or null for YouTube channels and unusable links. */
export function toCustomLink(channel: Channel): CustomLink | null {
  if (!isCustomLink(channel)) return null
  const href = getChannelUrl(channel.contentType, channel.url || channel.channelId)
  if (!href || href === "#") return null
  const url = httpUrl(href)
  if (!url) return null
  const domain = url.hostname.replace(/^www\./i, "")
  const icons: string[] = []
  if (isImageSource(channel.thumbnail)) icons.push(channel.thumbnail.trim())
  icons.push(`${url.origin}/favicon.ico`)
  return { id: String(channel.id), name: channel.name?.trim() || domain, href: url.href, domain, icons }
}

/** Custom links of a list of entries, in order, without duplicate URLs. */
export function getCustomLinks(channels: Channel[] | null | undefined): CustomLink[] {
  const seen = new Set<string>()
  const result: CustomLink[] = []
  for (const channel of channels ?? []) {
    const link = toCustomLink(channel)
    if (!link) continue
    const key = link.href.replace(/\/$/, "").toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(link)
  }
  return result
}
