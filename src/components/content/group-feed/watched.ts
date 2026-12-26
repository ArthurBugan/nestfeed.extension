import { updateKey } from "../lib/ext-storage"

/**
 * Videos the user has (partly) watched, so the group feed can draw YouTube's
 * red progress bar and hide watched videos. RSS carries no watch history, so
 * the WatchTracker content script records progress from the watch page's
 * <video> element and harvests the resume bars YouTube draws on its own
 * thumbnails. Stored as videoId -> [progress 0..1, updated at (s)], capped to
 * the most recent WATCHED_LIMIT entries.
 */

export const WATCHED_KEY = "nestfeed:watched"
export const WATCHED_LIMIT = 3000
/** From this fraction on a video counts as watched (YouTube's credits/end screen). */
export const WATCHED_THRESHOLD = 0.9

export type WatchedEntry = [progress: number, at: number]
export type WatchedMap = Record<string, WatchedEntry>

const round = (fraction: number) => Math.round(Math.min(1, Math.max(0, fraction)) * 100) / 100

export const progressOf = (map: WatchedMap | undefined, videoId: string) => map?.[videoId]?.[0] ?? 0

export const isWatched = (map: WatchedMap | undefined, videoId: string) =>
  progressOf(map, videoId) >= WATCHED_THRESHOLD

/**
 * Records progress, keeping the highest value seen (rewatching from the start
 * shouldn't un-watch a video). Returns `map` itself when nothing changes so
 * callers can skip the write. Over the limit, the oldest entries go.
 */
export function recordProgress(
  map: WatchedMap | undefined,
  updates: Record<string, number>,
  nowMs: number,
  limit = WATCHED_LIMIT
): WatchedMap | undefined {
  let next: WatchedMap | undefined
  const at = Math.floor(nowMs / 1000)
  for (const [videoId, fraction] of Object.entries(updates)) {
    if (!/^[\w-]{6,}$/.test(videoId) || !Number.isFinite(fraction)) continue
    const value = round(fraction)
    if (value <= 0 || value <= progressOf(next ?? map, videoId)) continue
    next ??= { ...map }
    next[videoId] = [value, at]
  }
  if (!next) return map
  const ids = Object.keys(next)
  if (ids.length > limit) {
    ids.sort((a, b) => next[a][1] - next[b][1])
    for (const id of ids.slice(0, ids.length - limit)) delete next[id]
  }
  return next
}

export function saveProgress(updates: Record<string, number>) {
  return updateKey<WatchedMap | undefined>(WATCHED_KEY, (prev) =>
    recordProgress(prev, updates, Date.now())
  )
}

/** "width: 37%;" -> 0.37 (YouTube's resume bar). */
export function parsePercentWidth(style: string | null | undefined): number | null {
  const match = style?.match(/width:\s*([\d.]+)%/)
  if (!match) return null
  const value = Number(match[1]) / 100
  return Number.isFinite(value) ? value : null
}

/** Video id of a /watch?v= or /shorts/ href. */
export function videoIdFromHref(href: string | null | undefined): string | null {
  if (!href) return null
  try {
    const url = new URL(href, "https://www.youtube.com")
    if (url.pathname === "/watch") return url.searchParams.get("v")
    return url.pathname.match(/^\/shorts\/([\w-]{6,})/)?.[1] ?? null
  } catch {
    return null
  }
}

const RESUME_BARS = [
  // Classic renderer.
  "ytd-thumbnail-overlay-resume-playback-renderer #progress",
  // View-model lockups (2024+ home/search/subscriptions).
  ".ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment"
].join(",")

/** Progress of every thumbnail on the page that has YouTube's red resume bar. */
export function harvestResumeBars(root: ParentNode = document): Record<string, number> {
  const found: Record<string, number> = {}
  for (const bar of Array.from(root.querySelectorAll<HTMLElement>(RESUME_BARS))) {
    const fraction = parsePercentWidth(bar.getAttribute("style"))
    if (!fraction) continue
    const link = bar.closest("a[href]")
      ?? bar.closest("ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer, yt-lockup-view-model")
        ?.querySelector("a[href*='/watch?v='], a[href^='/shorts/']")
    const id = videoIdFromHref(link?.getAttribute("href"))
    if (id) found[id] = Math.max(found[id] ?? 0, fraction)
  }
  return found
}
