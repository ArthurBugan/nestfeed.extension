/**
 * Parser for YouTube's public channel feed
 * (https://www.youtube.com/feeds/videos.xml?channel_id=UC…). It is an Atom
 * document with `yt:` and `media:` extensions and lists a channel's 15 most
 * recent uploads, Shorts included (their alternate link is /shorts/<id>).
 */

export interface FeedVideo {
  videoId: string
  title: string
  /** Same-origin path: "/watch?v=…" or "/shorts/…". */
  path: string
  isShort: boolean
  /** Publication time in ms since epoch (0 when missing). */
  published: number
  /** UC id of the uploader. */
  channelId: string
  channelName: string
  /** Key of the group channel this video was fetched for (for chips). */
  channelKey: string
  thumbnail: string
  views: number | null
}

const NS = {
  atom: "http://www.w3.org/2005/Atom",
  yt: "http://www.youtube.com/xml/schemas/2015",
  media: "http://search.yahoo.com/mrss/"
} as const

type Prefix = keyof typeof NS

/** Namespace-aware lookup with a qualified-name fallback for lenient parsers. */
function first(parent: Element | Document, prefix: Prefix, local: string): Element | null {
  const byNs = parent.getElementsByTagNameNS(NS[prefix], local)
  if (byNs.length) return byNs[0]
  const qualified = prefix === "atom" ? local : `${prefix}:${local}`
  return parent.getElementsByTagName(qualified)[0] ?? null
}

function all(parent: Element | Document, prefix: Prefix, local: string): Element[] {
  const byNs = parent.getElementsByTagNameNS(NS[prefix], local)
  if (byNs.length) return Array.from(byNs)
  const qualified = prefix === "atom" ? local : `${prefix}:${local}`
  return Array.from(parent.getElementsByTagName(qualified))
}

const text = (el: Element | null) => el?.textContent?.trim() ?? ""

/** Thumbnail that always exists; 4:3 with letterbox bars, cropped by object-cover. */
export const thumbnailUrl = (videoId: string) =>
  `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`

function toPath(href: string, videoId: string): { path: string; isShort: boolean } {
  let pathname = ""
  try {
    pathname = new URL(href, "https://www.youtube.com").pathname
  } catch {
    // Fall through to the watch URL.
  }
  if (pathname.startsWith("/shorts/")) return { path: `/shorts/${videoId}`, isShort: true }
  return { path: `/watch?v=${videoId}`, isShort: false }
}

export class FeedParseError extends Error {}

/**
 * Parses a channel feed into videos (feed order, newest first). Throws
 * FeedParseError when the document is not a feed (HTML error pages, consent
 * interstitials), so callers can treat it as a failed channel.
 */
export function parseChannelFeed(xml: string, channelKey = ""): FeedVideo[] {
  const doc = new DOMParser().parseFromString(xml, "application/xml")
  const root = doc.documentElement
  if (!root || root.nodeName === "parsererror" || doc.getElementsByTagName("parsererror").length)
    throw new FeedParseError("Invalid feed XML")
  if (root.localName !== "feed") throw new FeedParseError("Not an Atom feed")

  const feedAuthor = text(first(root, "atom", "title"))

  const videos: FeedVideo[] = []
  for (const entry of all(root, "atom", "entry")) {
    const videoId =
      text(first(entry, "yt", "videoId")) ||
      text(first(entry, "atom", "id")).replace(/^yt:video:/, "")
    if (!/^[\w-]{6,}$/.test(videoId)) continue

    const link = all(entry, "atom", "link").find(
      (el) => (el.getAttribute("rel") ?? "alternate") === "alternate"
    )
    const { path, isShort } = toPath(link?.getAttribute("href") ?? "", videoId)

    const author = first(entry, "atom", "author")
    const published = Date.parse(text(first(entry, "atom", "published")))
    const stats = first(entry, "media", "statistics")
    const views = stats ? Number(stats.getAttribute("views")) : NaN

    videos.push({
      videoId,
      title: text(first(entry, "atom", "title")) || text(first(entry, "media", "title")),
      path,
      isShort,
      published: Number.isFinite(published) ? published : 0,
      channelId: text(first(entry, "yt", "channelId")),
      channelName: (author && text(first(author, "atom", "name"))) || feedAuthor,
      channelKey,
      thumbnail: thumbnailUrl(videoId),
      views: Number.isFinite(views) ? views : null
    })
  }
  return videos
}
