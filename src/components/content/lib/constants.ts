/** Where users manage (create, rename, reorder) their groups. */
export const DASHBOARD_GROUPS_URL = "https://nestfeed.app/dashboard/groups"

/** Iconify name used when a group has no icon (or its icon fails to load). */
export const DEFAULT_GROUP_ICON = "lucide:folder-kanban"

/** Same limit the original content scripts used when listing groups. */
export const GROUPS_LIMIT = 100

/** Font stack YouTube uses for its own chrome (guide, buttons). */
export const YOUTUBE_FONT = '"Roboto", "Arial", sans-serif'

export function openDashboard() {
  window.open(DASHBOARD_GROUPS_URL, "_blank", "noopener")
}
