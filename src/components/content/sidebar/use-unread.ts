import { useEffect, useMemo, useSyncExternalStore } from "react"

import { collectGroupChannels } from "../feed-filter/match"
import { FEED_PREFS_KEY, type FeedPrefsMap } from "../group-feed/feed-prefs"
import { createLimiter, getFeedChannels, type FeedChannel } from "../group-feed/feed-utils"
import {
  countUnread,
  DIGEST_KEY,
  DIGEST_MAX_AGE,
  ensureBaselines,
  LAST_SEEN_KEY,
  readDigests,
  saveDigests,
  staleChannels,
  toDigest,
  type DigestMap,
  type LastSeenMap
} from "../group-feed/seen"
import { fetchChannelFeed } from "../group-feed/use-group-feed"
import type { GroupNode } from "../lib/group-tree"
import { readKey, watchKey } from "../lib/ext-storage"

/* -------------------------------------------------------------------------- */
/* Shared snapshot of the stored maps (one load + listener per script)        */
/* -------------------------------------------------------------------------- */

interface UnreadSnapshot {
  lastSeen?: LastSeenMap
  digests?: DigestMap
  prefs?: FeedPrefsMap
}

let snapshot: UnreadSnapshot = {}
const subscribers = new Set<() => void>()
let started = false

function set(patch: UnreadSnapshot) {
  snapshot = { ...snapshot, ...patch }
  for (const notify of subscribers) notify()
}

function start() {
  if (started) return
  started = true
  void Promise.all([
    readKey<LastSeenMap>(LAST_SEEN_KEY),
    readKey<DigestMap>(DIGEST_KEY),
    readKey<FeedPrefsMap>(FEED_PREFS_KEY)
  ]).then(([lastSeen, digests, prefs]) => set({ lastSeen, digests, prefs }))
  watchKey<LastSeenMap>(LAST_SEEN_KEY, (lastSeen) => set({ lastSeen }))
  watchKey<DigestMap>(DIGEST_KEY, (digests) => set({ digests }))
  watchKey<FeedPrefsMap>(FEED_PREFS_KEY, (prefs) => set({ prefs }))
}

function subscribe(notify: () => void) {
  start()
  subscribers.add(notify)
  return () => subscribers.delete(notify)
}

const useSnapshot = () => useSyncExternalStore(subscribe, () => snapshot, () => snapshot)

/* -------------------------------------------------------------------------- */
/* Lazy digest refresh                                                        */
/* -------------------------------------------------------------------------- */

/** Guide refreshes are background work: gentler than the feed's own 4. */
const limit = createLimiter(2)
const inflight = new Set<string>()

/**
 * Refetches the feeds of these channels whose digest is missing or older
 * than DIGEST_MAX_AGE, two at a time, skipping ones already in flight and
 * doing nothing in background tabs. A failure is stored too (keeping the
 * previous videos) so a broken channel is retried only after the same delay.
 */
export async function refreshDigests(channels: FeedChannel[]): Promise<void> {
  if (channels.length === 0 || document.visibilityState === "hidden") return
  const digests = await readDigests()
  for (const channel of staleChannels(channels, digests, Date.now())) {
    if (inflight.has(channel.key)) continue
    inflight.add(channel.key)
    void limit(() => fetchChannelFeed(channel))
      .then(
        (videos) => saveDigests({ [channel.key]: toDigest(videos, Date.now()) }),
        () =>
          saveDigests({
            [channel.key]: { at: Date.now(), v: digests?.[channel.key]?.v ?? [], failed: true }
          })
      )
      // Held until the batched digest write has landed.
      .finally(() => setTimeout(() => inflight.delete(channel.key), 1000))
  }
}

/* -------------------------------------------------------------------------- */
/* Hooks                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Unread ("new since last visit") counts for these groups: uploads in the
 * group's feed (its own and its subgroups' channels, exactly what opening it
 * shows) newer than its last visit. `null` = unknown yet.
 *
 * With `refresh`, the groups are on screen: they get a last-seen baseline if
 * they never had one, and their stale channel digests are refetched now and
 * every DIGEST_MAX_AGE while they stay mounted. Without it the counts come
 * from whatever digests are already stored (no network).
 */
export function useUnreadCounts(
  nodes: GroupNode[],
  { refresh = true }: { refresh?: boolean } = {}
): Map<string, number | null> {
  const state = useSnapshot()

  const channelsById = useMemo(
    () => new Map(nodes.map((node) => [node.id, getFeedChannels(collectGroupChannels(node))])),
    [nodes]
  )
  const refreshKey = refresh
    ? Array.from(channelsById, ([id, channels]) => `${id}:${channels.map((c) => c.key).join(",")}`).join("|")
    : ""

  useEffect(() => {
    if (!refreshKey) return
    const ids = Array.from(channelsById.keys())
    const channels = Array.from(channelsById.values()).flat()
    void ensureBaselines(ids)
    const run = () => void refreshDigests(channels)
    run()
    const timer = setInterval(run, DIGEST_MAX_AGE)
    document.addEventListener("visibilitychange", run)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", run)
    }
    // channelsById is captured through refreshKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey])

  return useMemo(() => {
    const counts = new Map<string, number | null>()
    for (const [id, channels] of channelsById) {
      counts.set(
        id,
        countUnread(
          channels.map((channel) => channel.key),
          state.digests,
          state.lastSeen?.[id],
          state.prefs?.[id]?.kind
        )
      )
    }
    return counts
  }, [channelsById, state])
}

export function useGroupUnread(node: GroupNode, options?: { refresh?: boolean }): number | null {
  const nodes = useMemo(() => [node], [node])
  return useUnreadCounts(nodes, options).get(node.id) ?? null
}
