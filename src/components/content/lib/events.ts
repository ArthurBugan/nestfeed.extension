/**
 * All of the extension's content scripts on a page share one isolated world
 * (and therefore `document`), but each Plasmo entry bundles its own
 * QueryClient. These DOM events keep them in sync: e.g. adding a channel from
 * the quick-add button refreshes the counts in the sidebar.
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
