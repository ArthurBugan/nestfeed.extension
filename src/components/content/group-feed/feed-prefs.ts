import { updateKey } from "../lib/ext-storage"
import type { FeedKind } from "./feed-utils"

/**
 * Per-group feed preferences, remembered across visits, tabs and devices'
 * sessions: the last kind chip (so "Videos" works as "hide Shorts by default"
 * for that group) and whether watched videos are hidden.
 */
export const FEED_PREFS_KEY = "nestfeed:feed-prefs"

export interface GroupFeedPrefs {
  kind?: FeedKind
  hideWatched?: boolean
}

export type FeedPrefsMap = Record<string, GroupFeedPrefs>

export function withGroupPrefs(
  map: FeedPrefsMap | undefined,
  groupId: string,
  patch: GroupFeedPrefs
): FeedPrefsMap {
  const merged = { ...map?.[groupId], ...patch }
  // "all" and false are the defaults; don't store them.
  if (merged.kind === "all") delete merged.kind
  if (!merged.hideWatched) delete merged.hideWatched
  const next = { ...map }
  if (Object.keys(merged).length) next[groupId] = merged
  else delete next[groupId]
  return next
}

export function saveGroupPrefs(groupId: string, patch: GroupFeedPrefs) {
  return updateKey<FeedPrefsMap>(FEED_PREFS_KEY, (prev) => withGroupPrefs(prev, groupId, patch))
}
