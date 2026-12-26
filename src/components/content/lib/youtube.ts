/**
 * Pure helpers that read YouTube's DOM. Kept free of React so they can be unit
 * tested against static markup.
 */

export type PageKind = "watch" | "shorts" | "other"

type LocationLike = Pick<Location, "pathname" | "search">

export function getPageKind(loc: LocationLike = location): PageKind {
  if (loc.pathname === "/watch" && new URLSearchParams(loc.search).has("v"))
    return "watch"
  if (loc.pathname.startsWith("/shorts/")) return "shorts"
  return "other"
}

export function getVideoId(loc: LocationLike = location): string | null {
  const kind = getPageKind(loc)
  if (kind === "watch") return new URLSearchParams(loc.search).get("v")
  if (kind === "shorts") return loc.pathname.split("/")[2] || null
  return null
}

/* -------------------------------------------------------------------------- */
/* Channel identity                                                           */
/* -------------------------------------------------------------------------- */

export interface ChannelIdentity {
  /** Canonical "UC…" channel id. */
  ucId: string | null
  /** Lower-cased "@handle". */
  handle: string | null
}

const UC_ID = /(UC[\w-]{22})/
const HANDLE = /@([^/?#\s"]+)/

/**
 * Parses any way a channel may have been stored or linked — "UC…",
 * "/channel/UC…", "@name", "/@name", full URLs — into a comparable identity.
 */
export function parseChannelIdentity(value?: string | null): ChannelIdentity {
  if (!value) return { ucId: null, handle: null }
  let decoded = value.trim()
  try {
    decoded = decodeURIComponent(decoded)
  } catch {
    // Keep the raw value when it is not valid URI encoding.
  }
  const ucId = decoded.match(UC_ID)?.[1] ?? null
  const handle = ucId ? null : decoded.match(HANDLE)?.[1]
  return { ucId, handle: handle ? `@${handle.toLowerCase()}` : null }
}

/**
 * True when any of the stored values identifies the same channel. Exact
 * matches only: the previous substring matching made "@abc" match "@abcdef".
 */
export function isSameChannel(
  current: ChannelIdentity,
  storedValues: Array<string | null | undefined>
) {
  return storedValues.some((value) => {
    const stored = parseChannelIdentity(value)
    if (current.ucId && stored.ucId) return current.ucId === stored.ucId
    if (current.handle && stored.handle) return current.handle === stored.handle
    return false
  })
}

/* -------------------------------------------------------------------------- */
/* Channel info from the page                                                 */
/* -------------------------------------------------------------------------- */

export interface ChannelInfo extends ChannelIdentity {
  /** Value sent to the API as both `channelId` and `url` (UC id preferred). */
  channelId: string
  channelName: string
  thumbnail: string
  channelUrl: string
}

export const EMPTY_CHANNEL: ChannelInfo = {
  ucId: null,
  handle: null,
  channelId: "",
  channelName: "",
  thumbnail: "",
  channelUrl: ""
}

const CHANNEL_LINK = 'a[href*="/channel/"], a[href*="/@"]'
const AVATAR_LINK = '#avatar a[href*="/channel/"], #avatar a[href*="/@"]'
const CHANNEL_NAME =
  "ytd-channel-name a, #channel-name a, #owner-name a, a#owner-name, #upload-info a"

/** Reads the channel shown inside `scope` (watch owner row, shorts channel bar). */
export function readChannelFromScope(scope: ParentNode): ChannelInfo {
  const info: ChannelInfo = { ...EMPTY_CHANNEL }

  const link =
    scope.querySelector<HTMLAnchorElement>(AVATAR_LINK) ??
    scope.querySelector<HTMLAnchorElement>(CHANNEL_LINK)
  const href = link?.getAttribute("href") ?? ""
  if (href) {
    info.channelUrl = link.href || href
    Object.assign(info, parseChannelIdentity(href))
  }

  const nameEl =
    scope.querySelector(CHANNEL_NAME) ??
    Array.from(scope.querySelectorAll(CHANNEL_LINK)).find((a) =>
      a.textContent?.trim()
    )
  const name = nameEl?.textContent?.trim() ?? ""
  if (name && name.length < 100 && !name.includes("•")) info.channelName = name

  const avatar = Array.from(scope.querySelectorAll("img")).find((img) =>
    /^https?:/.test(img.getAttribute("src") ?? "")
  )
  if (avatar) info.thumbnail = avatar.getAttribute("src") ?? ""

  info.channelId = info.ucId ?? info.handle ?? ""
  return info
}

const pageDataCache = new Map<string, string | null>()

/**
 * Looks for the video's UC channel id in the server-rendered player response.
 * Only trusted when that response belongs to `videoId`: after an SPA
 * navigation the inline <script> still describes the first video loaded,
 * which previously made the button save the wrong channel.
 */
export function findChannelIdInPageData(
  videoId: string | null,
  doc: Document = document
): string | null {
  if (!videoId) return null
  if (pageDataCache.has(videoId)) return pageDataCache.get(videoId) ?? null

  const escaped = videoId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const pattern = new RegExp(
    `"videoDetails":\\{"videoId":"${escaped}"[\\s\\S]{0,20000}?"channelId":"(UC[\\w-]{22})"`
  )
  let found: string | null = null
  for (const script of Array.from(doc.querySelectorAll("script:not([src])"))) {
    const text = script.textContent ?? ""
    if (!text.includes(videoId) || !text.includes('"videoDetails"')) continue
    found = text.match(pattern)?.[1] ?? null
    if (found) break
  }
  pageDataCache.set(videoId, found)
  return found
}

/**
 * Full channel info for the current page: DOM first (always fresh), then the
 * matching server-rendered data for the UC id, then microformat meta tags.
 */
export function getChannelInfo(
  scope: ParentNode,
  loc: LocationLike = location,
  doc: Document = document
): ChannelInfo {
  const info = readChannelFromScope(scope)

  if (!info.ucId) {
    const fromData = findChannelIdInPageData(getVideoId(loc), doc)
    if (fromData) info.ucId = fromData
  }

  if (!info.ucId && !info.handle) {
    const meta = doc.querySelector<HTMLMetaElement>('meta[itemprop="channelId"]')
    const parsed = parseChannelIdentity(meta?.content)
    info.ucId = parsed.ucId
  }

  info.channelId = info.ucId ?? info.handle ?? ""
  return info
}

const handleCache = new Map<string, Promise<string | null>>()

/**
 * Resolves "@handle" to its UC id by reading the channel page's canonical
 * link, so channels are stored with the same id whether the page exposed a
 * handle or an id. Cached per handle for the lifetime of the page.
 */
export function resolveHandle(handle: string): Promise<string | null> {
  const key = handle.toLowerCase()
  let pending = handleCache.get(key)
  if (!pending) {
    pending = fetch(`/${encodeURIComponent(key).replace("%40", "@")}`)
      .then((res) => (res.ok ? res.text() : ""))
      .then(
        (html) =>
          html.match(/<link rel="canonical" href="[^"]*\/channel\/(UC[\w-]{22})"/)?.[1] ??
          html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] ??
          null
      )
      .catch(() => null)
    handleCache.set(key, pending)
    pending.then((id) => id ?? handleCache.delete(key))
  }
  return pending
}
