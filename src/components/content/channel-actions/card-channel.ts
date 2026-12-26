/**
 * Pure helpers that work out which channel a YouTube card (video lockup,
 * search result, channel header) belongs to. No React, no globals beyond the
 * DOM nodes passed in, so they can be unit tested against static markup.
 */
import {
  EMPTY_CHANNEL,
  parseChannelIdentity,
  type ChannelIdentity,
  type ChannelInfo
} from "../lib/youtube"

/* -------------------------------------------------------------------------- */
/* Page                                                                       */
/* -------------------------------------------------------------------------- */

const CHANNEL_PATH = /^\/(@[^/]+|channel\/UC[\w-]{22}|c\/[^/]+|user\/[^/]+)(\/|$)/

/** True on a channel's own pages (/@handle, /channel/UC…, /c/…, /user/…). */
export function isChannelPath(pathname: string) {
  return CHANNEL_PATH.test(pathname)
}

/** Identity encoded in a channel page path (legacy /c/ and /user/ have none). */
export function channelFromPath(pathname: string): ChannelIdentity {
  const match = pathname.match(CHANNEL_PATH)
  if (!match) return { ucId: null, handle: null }
  return parseChannelIdentity(`/${match[1]}`)
}

/* -------------------------------------------------------------------------- */
/* Bridge (main-world data)                                                   */
/* -------------------------------------------------------------------------- */

/** What the main-world bridge reads from YouTube's renderer data. */
export interface BridgeChannel {
  /** "UC…" channel id. */
  id?: string
  /** Canonical base url, usually "/@handle". */
  url?: string
  avatar?: string
  name?: string
}

const UC_EXACT = /^UC[\w-]{22}$/
const AVATAR_HOST = /^(https?:)?\/\/yt\d?\.(ggpht|googleusercontent)\.com\//

interface WalkLimits {
  maxDepth?: number
  maxNodes?: number
}

/**
 * Finds the first channel referenced by a renderer's data: the first
 * `browseEndpoint` whose `browseId` is a UC id (video lockups only link to
 * their channel through browse endpoints; watch links use watchEndpoint), plus
 * the first channel avatar url. Bounded so huge payloads can't stall the page.
 */
export function findChannelInData(
  data: unknown,
  { maxDepth = 28, maxNodes = 6000 }: WalkLimits = {}
): BridgeChannel {
  const found: BridgeChannel = {}
  const seen = new Set<object>()
  let nodes = 0

  const visit = (value: unknown, depth: number): boolean => {
    if (found.id && found.avatar) return true
    if (typeof value === "string") {
      if (!found.avatar && AVATAR_HOST.test(value)) found.avatar = value
      return false
    }
    if (!value || typeof value !== "object" || depth > maxDepth) return false
    if (seen.has(value) || ++nodes > maxNodes) return false
    seen.add(value)

    const browse = (value as { browseEndpoint?: { browseId?: unknown; canonicalBaseUrl?: unknown } })
      .browseEndpoint
    if (!found.id && browse && typeof browse.browseId === "string" && UC_EXACT.test(browse.browseId)) {
      found.id = browse.browseId
      if (typeof browse.canonicalBaseUrl === "string") found.url = browse.canonicalBaseUrl
    }

    for (const key of Object.keys(value)) {
      let child: unknown
      try {
        child = (value as Record<string, unknown>)[key]
      } catch {
        continue
      }
      if (visit(child, depth + 1)) return true
    }
    return false
  }

  visit(data, 0)
  return found
}

/** Attribute the main-world bridge writes its answer to. */
export const BRIDGE_ATTRIBUTE = "data-nestfeed-channel"
/** Event the isolated world dispatches on an element to ask the bridge. */
export const BRIDGE_EVENT = "nestfeed:identify"

export function encodeBridgeValue(value: BridgeChannel) {
  return JSON.stringify(value)
}

/** Parses the bridge attribute; null when absent or malformed. */
export function decodeBridgeValue(raw: string | null | undefined): BridgeChannel | null {
  if (raw == null) return null
  try {
    const value = JSON.parse(raw)
    if (!value || typeof value !== "object") return null
    const out: BridgeChannel = {}
    if (typeof value.id === "string" && UC_EXACT.test(value.id)) out.id = value.id
    if (typeof value.url === "string") out.url = value.url
    if (typeof value.avatar === "string") out.avatar = value.avatar
    if (typeof value.name === "string") out.name = value.name
    return out
  } catch {
    return null
  }
}

/* -------------------------------------------------------------------------- */
/* Cards                                                                      */
/* -------------------------------------------------------------------------- */

const CARD_CHANNEL_LINK = 'a[href^="/@"], a[href^="/channel/UC"], a[href*="youtube.com/@"], a[href*="youtube.com/channel/UC"]'
const CARD_CHANNEL_NAME = [
  "ytd-channel-name #text",
  "ytd-channel-name a",
  "#channel-name #text",
  // View-model lockups: first piece of text in the first metadata row.
  "yt-content-metadata-view-model [class*='MetadataRow'] > span",
  "yt-content-metadata-view-model .yt-content-metadata-view-model-wiz__metadata-row > span"
].join(", ")
const VIDEO_LINK = 'a[href^="/watch?"], a[href^="/shorts/"]'

/** The card's main video link, used to notice when YouTube recycles a card. */
export function getCardVideoHref(card: ParentNode): string {
  return card.querySelector<HTMLAnchorElement>(VIDEO_LINK)?.getAttribute("href") ?? ""
}

/** Video id from a card's watch/shorts link. */
export function getCardVideoId(card: ParentNode): string | null {
  const href = getCardVideoHref(card)
  if (!href) return null
  if (href.startsWith("/shorts/")) return href.split(/[/?#]/)[2] || null
  try {
    return new URL(href, "https://www.youtube.com").searchParams.get("v")
  } catch {
    return null
  }
}

const cleanName = (value: string | null | undefined) => {
  const name = value?.replace(/\s+/g, " ").trim() ?? ""
  return name && name.length < 100 && !name.includes("•") ? name : ""
}

/**
 * Channel shown on a card, from its markup only: channel links (search
 * results, grids) and the byline text. Watch-page related lockups render the
 * byline as plain text, so the identity may be empty; the bridge fills it in.
 */
export function readCardChannel(card: ParentNode, bridge?: BridgeChannel | null): ChannelInfo {
  const info: ChannelInfo = { ...EMPTY_CHANNEL }

  const link = card.querySelector<HTMLAnchorElement>(CARD_CHANNEL_LINK)
  const href = link?.getAttribute("href") ?? ""
  if (href) {
    Object.assign(info, parseChannelIdentity(href))
    info.channelUrl = href
  }

  if (bridge?.id) {
    info.ucId = bridge.id
    if (!info.handle && bridge.url) info.handle = parseChannelIdentity(bridge.url).handle
    info.channelUrl ||= bridge.url || `/channel/${bridge.id}`
  }

  const nameEl = card.querySelector(CARD_CHANNEL_NAME)
  info.channelName =
    cleanName(nameEl?.textContent) || cleanName(link?.textContent) || cleanName(bridge?.name)

  const avatar = Array.from(card.querySelectorAll("img")).find((img) =>
    AVATAR_HOST.test(img.getAttribute("src") ?? "")
  )
  info.thumbnail = avatar?.getAttribute("src") || bridge?.avatar || ""
  if (info.thumbnail.startsWith("//")) info.thumbnail = `https:${info.thumbnail}`

  info.channelId = info.ucId ?? info.handle ?? ""
  return info
}

/** True when two identities point at the same channel. */
export function sameIdentity(a: ChannelIdentity | null | undefined, b: ChannelIdentity | null | undefined) {
  if (!a || !b) return false
  if (a.ucId && b.ucId) return a.ucId === b.ucId
  if (a.handle && b.handle) return a.handle === b.handle
  return false
}

/* -------------------------------------------------------------------------- */
/* oEmbed fallback                                                            */
/* -------------------------------------------------------------------------- */

/** Channel from YouTube's oEmbed response ({ author_name, author_url }). */
export function channelFromOembed(json: unknown): Pick<ChannelInfo, "ucId" | "handle" | "channelName" | "channelUrl"> | null {
  if (!json || typeof json !== "object") return null
  const { author_name, author_url } = json as { author_name?: unknown; author_url?: unknown }
  if (typeof author_url !== "string") return null
  const identity = parseChannelIdentity(author_url)
  if (!identity.ucId && !identity.handle) return null
  return {
    ...identity,
    channelName: typeof author_name === "string" ? author_name : "",
    channelUrl: author_url
  }
}

/* -------------------------------------------------------------------------- */
/* Channel page header                                                        */
/* -------------------------------------------------------------------------- */

const HEADER_NAME = "h1, #channel-name #text, yt-dynamic-text-view-model"
const HEADER_HANDLE = "yt-content-metadata-view-model span, #channel-handle, #channel-tagline"

/**
 * Channel shown in a channel page header. The page path wins (it is always
 * current after SPA navigation); the header's "@handle" text and the bridge
 * (the browse response's channel metadata) fill in what the path lacks.
 */
export function readHeaderChannel(scope: ParentNode, pathname: string, bridge?: BridgeChannel | null): ChannelInfo {
  const info: ChannelInfo = { ...EMPTY_CHANNEL }
  const fromPath = channelFromPath(pathname)
  info.ucId = fromPath.ucId
  info.handle = fromPath.handle

  if (!info.handle) {
    const text = Array.from(scope.querySelectorAll(HEADER_HANDLE))
      .map((el) => el.textContent?.trim() ?? "")
      .find((value) => /^@[^\s/]+$/.test(value))
    if (text) info.handle = parseChannelIdentity(text).handle
  }

  // Only trust the bridge when it describes this page's channel.
  const bridgeHandle = bridge?.url ? parseChannelIdentity(bridge.url).handle : null
  const bridgeMatches =
    !!bridge?.id &&
    (fromPath.ucId ? fromPath.ucId === bridge.id : !info.handle || !bridgeHandle || bridgeHandle === info.handle)
  if (bridgeMatches) {
    info.ucId ||= bridge.id
    info.handle ||= bridgeHandle
  }

  const h1 = scope.querySelector(HEADER_NAME)
  info.channelName = cleanName(h1?.textContent) || (bridgeMatches ? cleanName(bridge?.name) : "")

  const avatar = Array.from(scope.querySelectorAll("img")).find((img) =>
    AVATAR_HOST.test(img.getAttribute("src") ?? "")
  )
  info.thumbnail = avatar?.getAttribute("src") || (bridgeMatches ? bridge?.avatar : "") || ""
  if (info.thumbnail.startsWith("//")) info.thumbnail = `https:${info.thumbnail}`

  info.channelUrl = info.ucId ? `/channel/${info.ucId}` : info.handle ? `/${info.handle}` : pathname
  info.channelId = info.ucId ?? info.handle ?? ""
  return info
}
