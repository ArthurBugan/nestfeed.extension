import { readKey, updateKey } from "../lib/ext-storage"
import type { FeedChannel, FeedKind } from "./feed-utils"
import type { FeedVideo } from "./rss"

/**
 * "New since last visit". Two stored maps, both in chrome.storage.local so
 * every tab and content script agrees:
 *
 * - last-seen: group id -> ms timestamp up to which the user has seen that
 *   group's feed. A group with no entry gets a baseline of "now" the first
 *   time it is shown, so installing (or creating a group) never produces a
 *   wall of badges; anything uploaded after that counts.
 * - feed digests: channel key -> the video ids/publish times of its latest
 *   feed, with the time it was fetched. The group feed writes them for free
 *   whenever it loads a channel; the guide refreshes them lazily (visible
 *   groups only, at most every DIGEST_MAX_AGE). Unread counts are derived
 *   from these two maps, so they never need to be stored themselves.
 */

export const LAST_SEEN_KEY = "nestfeed:group-last-seen"
export const DIGEST_KEY = "nestfeed:feed-digests"

/** A channel's digest older than this is refetched (when its group is shown). */
export const DIGEST_MAX_AGE = 15 * 60 * 1000
/** Digests not refreshed for this long belong to channels nobody looks at. */
const DIGEST_TTL = 14 * 24 * 60 * 60 * 1000

export type LastSeenMap = Record<string, number>

/** [videoId, published ms, 1 when a Short]. Compact: hundreds of channels fit easily. */
export type DigestEntry = [string, number, 0 | 1]

export interface ChannelDigest {
  /** When the feed was fetched (ms). */
  at: number
  v: DigestEntry[]
  /** The last fetch failed; `v` is the previous result. */
  failed?: boolean
}

export type DigestMap = Record<string, ChannelDigest>

/* -------------------------------------------------------------------------- */
/* Pure logic                                                                 */
/* -------------------------------------------------------------------------- */

export const isNewSince = (published: number, since: number | undefined) =>
  since != null && published > since

/** Never moves a group's last-seen time backwards. */
export function withSeen(map: LastSeenMap | undefined, groupId: string, at: number): LastSeenMap {
  const prev = map?.[groupId]
  if (prev != null && prev >= at) return map
  return { ...map, [groupId]: at }
}

/** Gives groups that were never seen a baseline of `now` (first-visit rule). */
export function withBaselines(
  map: LastSeenMap | undefined,
  groupIds: string[],
  now: number
): LastSeenMap | undefined {
  const missing = groupIds.filter((id) => map?.[id] == null)
  if (missing.length === 0) return map
  const next = { ...map }
  for (const id of missing) next[id] = now
  return next
}

export function toDigest(videos: FeedVideo[], at: number): ChannelDigest {
  return { at, v: videos.map((video) => [video.videoId, video.published, video.isShort ? 1 : 0]) }
}

/** Channels whose digest is missing or older than `maxAge`. */
export function staleChannels(
  channels: FeedChannel[],
  digests: DigestMap | undefined,
  now: number,
  maxAge = DIGEST_MAX_AGE
): FeedChannel[] {
  return channels.filter((channel) => {
    const digest = digests?.[channel.key]
    return !digest || now - digest.at >= maxAge
  })
}

/**
 * Videos of these channels published after `since`, without duplicates
 * (collabs show up in two feeds). `kind` mirrors the group's remembered
 * chip, so a group that hides Shorts doesn't count them either. `null` when
 * the group has no baseline yet or none of its channels have a digest.
 */
export function countUnread(
  channelKeys: string[],
  digests: DigestMap | undefined,
  since: number | undefined,
  kind: FeedKind = "all"
): number | null {
  if (since == null || !digests) return null
  const ids = new Set<string>()
  let known = false
  for (const key of channelKeys) {
    const digest = digests[key]
    if (!digest) continue
    known = true
    for (const [id, published, short] of digest.v) {
      if (published <= since) continue
      if (kind === "videos" && short) continue
      if (kind === "shorts" && !short) continue
      ids.add(id)
    }
  }
  return known ? ids.size : null
}

/** Merges fresh digests in, dropping ones nobody has refreshed for weeks. */
export function mergeDigests(
  prev: DigestMap | undefined,
  updates: DigestMap,
  now: number
): DigestMap {
  const next: DigestMap = {}
  for (const [key, digest] of Object.entries(prev ?? {})) {
    if (now - digest.at < DIGEST_TTL) next[key] = digest
  }
  for (const [key, digest] of Object.entries(updates)) {
    const current = next[key]
    if (!current || digest.at >= current.at) next[key] = digest
  }
  return next
}

/* -------------------------------------------------------------------------- */
/* Storage                                                                    */
/* -------------------------------------------------------------------------- */

export const readLastSeen = () => readKey<LastSeenMap>(LAST_SEEN_KEY)
export const readDigests = () => readKey<DigestMap>(DIGEST_KEY)

export function markGroupSeen(groupId: string, at = Date.now()) {
  return updateKey<LastSeenMap>(LAST_SEEN_KEY, (prev) => withSeen(prev, groupId, at))
}

export function ensureBaselines(groupIds: string[], now = Date.now()) {
  return updateKey<LastSeenMap | undefined>(LAST_SEEN_KEY, (prev) =>
    withBaselines(prev, groupIds, now)
  )
}

/** Batches digest writes (many channels settle within a few hundred ms). */
let pending: DigestMap = {}
let flushTimer: ReturnType<typeof setTimeout> | null = null

export function saveDigests(updates: DigestMap, delay = 400): void {
  pending = { ...pending, ...updates }
  if (flushTimer) return
  flushTimer = setTimeout(() => {
    flushTimer = null
    const batch = pending
    pending = {}
    void updateKey<DigestMap>(DIGEST_KEY, (prev) => mergeDigests(prev, batch, Date.now()))
  }, delay)
}
