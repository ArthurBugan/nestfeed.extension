/**
 * All of the extension's content scripts on a page share one isolated world
 * (and therefore `document`). These DOM events keep them in sync: e.g. adding
 * a channel from the quick-add button refreshes the counts in the sidebar.
 *
 * User + groups now come from the background snapshot (src/core/snapshot),
 * which every script and tab follows through chrome.storage.onChanged; the
 * invalidations these events trigger simply ask the background for a forced
 * refresh, so they are a same-page fallback rather than the sync mechanism.
 */
export const GROUPS_CHANGED_EVENT = "nestfeed:groups-changed"
export const OPEN_ADD_WEBSITE_EVENT = "nestfeed:open-add-website"
export function notifyGroupsChanged() {
  document.dispatchEvent(new CustomEvent(GROUPS_CHANGED_EVENT))
}

export function onGroupsChanged(listener: () => void) {
  document.addEventListener(GROUPS_CHANGED_EVENT, listener)
  return () => document.removeEventListener(GROUPS_CHANGED_EVENT, listener)
}

/**
 * Opens the full-width "group feed" view (src/contents/GroupFeed.tsx) for a
 * group. Dispatched by the sidebar and the feed filter bar; detail is
 * `{ groupId: string }`.
 */
export const OPEN_GROUP_FEED_EVENT = "nestfeed:open-group-feed"

export interface OpenGroupFeedDetail {
  groupId: string
}

/** Returns true when a listener (the group feed view) handled the event. */
export function openGroupFeed(groupId: string): boolean {
  return !document.dispatchEvent(
    new CustomEvent<OpenGroupFeedDetail>(OPEN_GROUP_FEED_EVENT, {
      detail: { groupId },
      cancelable: true
    })
  )
}

export function onOpenGroupFeed(listener: (groupId: string) => void) {
  const handler = (event: Event) => {
    const groupId = (event as CustomEvent<Partial<OpenGroupFeedDetail>>).detail?.groupId
    if (!groupId) return
    // Tell the dispatcher (e.g. the sidebar) the feed handled it, so it does
    // not fall back to expanding the group.
    event.preventDefault()
    listener(String(groupId))
  }
  document.addEventListener(OPEN_GROUP_FEED_EVENT, handler)
  return () => document.removeEventListener(OPEN_GROUP_FEED_EVENT, handler)
}
