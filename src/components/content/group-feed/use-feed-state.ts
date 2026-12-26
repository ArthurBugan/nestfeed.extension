import { useCallback, useEffect, useRef, useState } from "react"

import { readKey, useStoredValue } from "../lib/ext-storage"
import { FEED_PREFS_KEY, saveGroupPrefs, type FeedPrefsMap, type GroupFeedPrefs } from "./feed-prefs"
import { LAST_SEEN_KEY, markGroupSeen, type LastSeenMap } from "./seen"
import { WATCHED_KEY, type WatchedMap } from "./watched"

/** The view counts as "seen" after it has been open this long (and on close). */
export const MARK_SEEN_DELAY = 3000

/**
 * Last-visit bookkeeping for one open group feed. `since` is the group's
 * last-seen time as it was when the view opened, so NEW badges stay put
 * while the user looks at them even though the visit itself is recorded
 * (after MARK_SEEN_DELAY, and again on close) up to `fetchedAt`, the moment
 * the shown feeds were fetched — uploads newer than that weren't shown.
 */
export function useLastVisit(groupId: string, fetchedAt: number | null, allSettled: boolean) {
  const [since, setSince] = useState<number | null | undefined>(undefined)

  useEffect(() => {
    let active = true
    void readKey<LastSeenMap>(LAST_SEEN_KEY).then((map) => {
      if (active) setSince(map?.[groupId] ?? null)
    })
    return () => {
      active = false
    }
  }, [groupId])

  const latest = useRef(fetchedAt)
  latest.current = fetchedAt

  useEffect(() => {
    if (!allSettled || fetchedAt == null) return
    const timer = setTimeout(() => void markGroupSeen(groupId, fetchedAt), MARK_SEEN_DELAY)
    return () => clearTimeout(timer)
  }, [groupId, fetchedAt, allSettled])

  useEffect(
    () => () => {
      if (latest.current != null) void markGroupSeen(groupId, latest.current)
    },
    [groupId]
  )

  const markAllSeen = useCallback(() => {
    const at = latest.current ?? Date.now()
    setSince(at)
    void markGroupSeen(groupId, at)
  }, [groupId])

  return { since: since ?? undefined, markAllSeen }
}

export function useWatched(): WatchedMap | undefined {
  return useStoredValue<WatchedMap>(WATCHED_KEY).value
}

/** This group's remembered chips, plus a setter that persists them. */
export function useGroupPrefs(groupId: string) {
  const { value, loaded } = useStoredValue<FeedPrefsMap>(FEED_PREFS_KEY)
  const prefs: GroupFeedPrefs = value?.[groupId] ?? {}
  const update = useCallback((patch: GroupFeedPrefs) => void saveGroupPrefs(groupId, patch), [groupId])
  return { prefs, loaded, update }
}
