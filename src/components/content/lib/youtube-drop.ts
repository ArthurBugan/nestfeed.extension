/**
 * Dropping YouTube links (video cards, channel links, links from other tabs)
 * onto a group in the guide: parse what was dropped and resolve it to the
 * channel to add. Parsing is pure; resolution takes `fetch` as a parameter.
 */
import { channelFromOembed } from "../channel-actions/card-channel"
import { EMPTY_CHANNEL, parseChannelIdentity, type ChannelIdentity, type ChannelInfo } from "./youtube"

/** Set on drags that start on a card, carrying the card's ChannelInfo as JSON. */
export const CHANNEL_DRAG_MIME = "application/x-nestfeed-channel"
/** Set on drags of rows inside the guide section itself. */
export { TREE_DRAG_MIME as GUIDE_DRAG_MIME } from "@/lib/group-moves"

export type YouTubeLink =
  | { kind: "video"; videoId: string; url: string }
  | { kind: "channel"; identity: ChannelIdentity; url: string }

const YT_HOST = /^(?:www\.|m\.|music\.)?youtube\.com$/i
const VIDEO_ID = /^[\w-]{11}$/
const UC_PATH = /^\/channel\/(UC[\w-]{22})(?:\/|$)/
const HANDLE_PATH = /^\/(@[^/?#\s]+)(?:\/|$)/

/** First URL in a text/uri-list or text/plain payload (comments and blank lines skipped). */
export function firstUrl(text: string | null | undefined): string | null {
  for (const line of (text ?? "").split(/\r?\n/)) {
    const value = line.trim()
    if (value && !value.startsWith("#")) return value
  }
  return null
}

/**
 * Recognizes the YouTube links worth dropping: /watch?v=…, /shorts/…,
 * /live/…, /embed/…, youtu.be/…, /@handle and /channel/UC…. Relative paths
 * are read against youtube.com (cards use relative hrefs).
 */
export function parseYouTubeLink(raw: string | null | undefined): YouTubeLink | null {
  const value = firstUrl(raw)
  if (!value) return null
  let url: URL
  try {
    url = new URL(value, "https://www.youtube.com")
  } catch {
    return null
  }
  if (!/^https?:$/.test(url.protocol)) return null

  const canonical = (path: string) => `https://www.youtube.com${path}`

  if (url.hostname.toLowerCase() === "youtu.be") {
    const id = url.pathname.split("/")[1] ?? ""
    return VIDEO_ID.test(id) ? { kind: "video", videoId: id, url: canonical(`/watch?v=${id}`) } : null
  }
  if (!YT_HOST.test(url.hostname)) return null

  const path = url.pathname
  if (path === "/watch") {
    const id = url.searchParams.get("v") ?? ""
    return VIDEO_ID.test(id) ? { kind: "video", videoId: id, url: canonical(`/watch?v=${id}`) } : null
  }
  const segments = path.split("/")
  if (["shorts", "live", "embed"].includes(segments[1] ?? "")) {
    const id = segments[2] ?? ""
    return VIDEO_ID.test(id) ? { kind: "video", videoId: id, url: canonical(`/watch?v=${id}`) } : null
  }
  const uc = path.match(UC_PATH)?.[1]
  if (uc) return { kind: "channel", identity: { ucId: uc, handle: null }, url: canonical(`/channel/${uc}`) }
  const handle = path.match(HANDLE_PATH)?.[1]
  if (handle) {
    const identity = parseChannelIdentity(handle)
    if (identity.handle) return { kind: "channel", identity, url: canonical(`/${identity.handle}`) }
  }
  return null
}

const decodeEntities = (value: string) =>
  value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")

const meta = (html: string, property: string) =>
  html.match(new RegExp(`<meta (?:property|name)="${property}" content="([^"]*)"`))?.[1]

/** Name, avatar and UC id from a channel page's HTML (og tags + canonical link). */
export function channelFromPageHtml(html: string): Partial<ChannelInfo> {
  const ucId =
    html.match(/<link rel="canonical" href="[^"]*\/channel\/(UC[\w-]{22})"/)?.[1] ??
    html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] ??
    null
  const name = meta(html, "og:title")
  const image = meta(html, "og:image")
  return {
    ...(ucId ? { ucId } : {}),
    ...(name ? { channelName: decodeEntities(name) } : {}),
    ...(image ? { thumbnail: decodeEntities(image) } : {})
  }
}

/** True when the info is complete enough to save. */
export const isSaveable = (info: ChannelInfo | null | undefined): info is ChannelInfo =>
  !!info?.channelId && !!info.channelName

/** Parses the CHANNEL_DRAG_MIME payload. */
export function decodeChannelDrag(raw: string | null | undefined): ChannelInfo | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw)
    if (!value || typeof value !== "object") return null
    const info: ChannelInfo = { ...EMPTY_CHANNEL }
    for (const key of Object.keys(EMPTY_CHANNEL) as (keyof ChannelInfo)[]) {
      const field = value[key]
      if (typeof field === "string") (info as unknown as Record<string, string>)[key] = field
    }
    const identity = parseChannelIdentity(info.ucId || info.handle || info.channelId)
    info.ucId = identity.ucId
    info.handle = info.handle ? parseChannelIdentity(info.handle).handle : identity.handle
    info.channelId = info.ucId ?? info.handle ?? ""
    return info.channelId ? info : null
  } catch {
    return null
  }
}

type FetchLike = (input: string) => Promise<Pick<Response, "ok" | "text" | "json">>

/**
 * The channel behind a dropped link. Videos go through oEmbed (author name and
 * url), then the channel page for its UC id and avatar; channel links go to
 * the channel page directly. Returns null when the channel can't be found.
 */
export async function resolveLinkChannel(link: YouTubeLink, fetchImpl: FetchLike): Promise<ChannelInfo | null> {
  const info: ChannelInfo = { ...EMPTY_CHANNEL }
  let pageUrl: string

  if (link.kind === "video") {
    try {
      const res = await fetchImpl(
        `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link.url)}`
      )
      const fromOembed = res.ok ? channelFromOembed(await res.json()) : null
      if (!fromOembed) return null
      Object.assign(info, fromOembed)
      pageUrl = fromOembed.channelUrl
    } catch {
      return null
    }
  } else {
    Object.assign(info, link.identity)
    info.channelUrl = link.url
    pageUrl = link.url
  }

  try {
    const res = await fetchImpl(pageUrl)
    if (res.ok) {
      const page = channelFromPageHtml(await res.text())
      info.ucId ||= page.ucId ?? null
      info.channelName ||= page.channelName ?? ""
      info.thumbnail ||= page.thumbnail ?? ""
    }
  } catch {
    // The oEmbed data (name + handle) is still enough to save the channel.
  }

  info.channelId = info.ucId ?? info.handle ?? ""
  if (!info.channelName) info.channelName = info.handle ?? info.channelId
  return info.channelId ? info : null
}
