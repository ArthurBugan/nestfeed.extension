import type { Channel } from "@/hooks/useQuery/useGroups"

import { tp, uiLocale } from "@/lib/i18n"

import { isCustomLink } from "../lib/custom-link"
import { parseChannelIdentity } from "../lib/youtube"
import type { FeedVideo } from "./rss"

/* -------------------------------------------------------------------------- */
/* Channels                                                                   */
/* -------------------------------------------------------------------------- */

export interface FeedChannel {
  /** Stable key: the UC id, else the lower-cased @handle. */
  key: string
  ucId: string | null
  handle: string | null
  name: string
  thumbnail: string
}

/**
 * YouTube channels of a group that a feed can be fetched for. Channels from
 * other platforms (contentType set to anything but "youtube") and values that
 * are neither a UC id nor a handle are skipped; duplicates are merged.
 */
export function getFeedChannels(channels: Channel[] | null | undefined): FeedChannel[] {
  const seen = new Set<string>()
  const result: FeedChannel[] = []
  for (const channel of channels ?? []) {
    if (isCustomLink(channel)) continue
    let identity = parseChannelIdentity(channel.channelId)
    if (!identity.ucId && !identity.handle) identity = parseChannelIdentity(channel.url)
    const key = identity.ucId ?? identity.handle
    if (!key || seen.has(key)) continue
    seen.add(key)
    result.push({
      key,
      ucId: identity.ucId,
      handle: identity.handle,
      name: channel.name || key,
      thumbnail: channel.thumbnail ?? ""
    })
  }
  return result
}

/* -------------------------------------------------------------------------- */
/* Videos                                                                     */
/* -------------------------------------------------------------------------- */

/** Flattens per-channel lists into one newest-first list without duplicates. */
export function mergeFeedVideos(lists: Array<FeedVideo[] | null | undefined>): FeedVideo[] {
  const byId = new Map<string, FeedVideo>()
  for (const list of lists) {
    for (const video of list ?? []) {
      if (!byId.has(video.videoId)) byId.set(video.videoId, video)
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => b.published - a.published || a.videoId.localeCompare(b.videoId)
  )
}

export type FeedKind = "all" | "videos" | "shorts"

export interface FeedFilter {
  kind: FeedKind
  /** FeedChannel.key, or null for every channel. */
  channelKey: string | null
}

export function filterFeedVideos(videos: FeedVideo[], filter: FeedFilter): FeedVideo[] {
  return videos.filter((video) => {
    if (filter.kind === "videos" && video.isShort) return false
    if (filter.kind === "shorts" && !video.isShort) return false
    if (filter.channelKey && video.channelKey !== filter.channelKey) return false
    return true
  })
}

/* -------------------------------------------------------------------------- */
/* Formatting                                                                 */
/* -------------------------------------------------------------------------- */

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
  ["second", 1]
]

/** "3 hours ago", like YouTube's own metadata line. */
export function formatRelativeTime(timestamp: number, now = Date.now(), locale = uiLocale()) {
  if (!timestamp) return ""
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000))
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "always" })
  for (const [unit, size] of UNITS) {
    if (seconds >= size || unit === "second") {
      return format.format(-Math.floor(seconds / size), unit)
    }
  }
  return ""
}

/** "2.6M views" */
export function formatViewCount(views: number | null, locale = uiLocale()) {
  if (views == null) return ""
  const compact = new Intl.NumberFormat(locale, { notation: "compact" }).format(views)
  return tp("feedViews", views, [], compact)
}

/* -------------------------------------------------------------------------- */
/* Deep link (#nestfeed-group=<id>)                                           */
/* -------------------------------------------------------------------------- */

export const GROUP_HASH_KEY = "nestfeed-group"

export function parseGroupFeedHash(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""))
  const id = params.get(GROUP_HASH_KEY)?.trim()
  return id || null
}

/** Returns `href` with the deep-link hash set (or removed when id is null). */
export function withGroupFeedHash(href: string, groupId: string | null): string {
  const url = new URL(href)
  const params = new URLSearchParams(url.hash.replace(/^#/, ""))
  if (groupId) params.set(GROUP_HASH_KEY, groupId)
  else params.delete(GROUP_HASH_KEY)
  const hash = params.toString()
  url.hash = hash ? `#${hash}` : ""
  return url.toString()
}

/* -------------------------------------------------------------------------- */
/* Concurrency                                                                */
/* -------------------------------------------------------------------------- */

/** Runs at most `limit` tasks at once; extra calls wait in FIFO order. */
export function createLimiter(limit: number) {
  let active = 0
  const queue: Array<() => void> = []

  const next = () => {
    if (active >= limit) return
    const start = queue.shift()
    if (start) {
      active += 1
      start()
    }
  }

  return function run<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push(() => {
        Promise.resolve()
          .then(task)
          .then(resolve, reject)
          .finally(() => {
            active -= 1
            next()
          })
      })
      next()
    })
  }
}

/* -------------------------------------------------------------------------- */
/* Play all                                                                   */
/* -------------------------------------------------------------------------- */

/** watch_videos accepts at most 50 ids. */
export const PLAY_ALL_LIMIT = 50

/**
 * YouTube's `watch_videos` endpoint turns a list of ids into an anonymous
 * playlist (it redirects to /watch?v=<first>&list=TL…) and starts playing,
 * no sign-in or saved playlist needed. Order is kept; duplicates dropped.
 */
export function buildPlayAllUrl(videoIds: string[], limit = PLAY_ALL_LIMIT): string | null {
  const ids = [...new Set(videoIds.filter((id) => /^[\w-]{11}$/.test(id)))].slice(0, limit)
  if (ids.length === 0) return null
  return `https://www.youtube.com/watch_videos?video_ids=${ids.join(",")}`
}

/** A channel's page: canonical /channel/UC… when known, else its @handle. */
export function channelPath(channel: Pick<FeedChannel, "ucId" | "handle" | "key">): string {
  if (channel.ucId) return `/channel/${channel.ucId}`
  const handle = channel.handle ?? channel.key
  return `/${handle.startsWith("@") ? handle : `@${handle}`}`
}
