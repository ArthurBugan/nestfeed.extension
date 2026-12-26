import { withGroupFeedHash } from "../group-feed/feed-utils"
import { groupDashboardUrl } from "../lib/constants"
import { openGroupFeed } from "../lib/events"
import { parseChannelIdentity } from "../lib/youtube"

/** Opens a group's feed in place; falls back to the deep link. */
export function goToGroupFeed(groupId: string) {
  if (openGroupFeed(groupId)) return
  location.assign(withGroupFeedHash(location.href, groupId))
}

export function openGroupOnNestfeed(groupId: string) {
  window.open(groupDashboardUrl(groupId), "_blank", "noopener")
}

/**
 * Goes to a channel page through YouTube's router (no reload) when the UC id
 * is known, otherwise with a regular navigation. External links (websites,
 * Crunchyroll) and `newTab` open a new tab.
 */
export function goToChannel(href: string, { external = false, newTab = false } = {}) {
  if (external || newTab) {
    window.open(href, "_blank", "noopener")
    return
  }
  const url = new URL(href, location.href)
  const { ucId } = parseChannelIdentity(url.pathname)
  const app = document.querySelector("ytd-app")
  const before = location.href
  if (app && ucId && url.hostname.endsWith("youtube.com")) {
    try {
      app.dispatchEvent(
        new CustomEvent("yt-navigate", {
          bubbles: true,
          composed: true,
          detail: {
            endpoint: {
              commandMetadata: {
                webCommandMetadata: { url: url.pathname, webPageType: "WEB_PAGE_TYPE_CHANNEL", rootVe: 3611 }
              },
              browseEndpoint: { browseId: ucId }
            }
          }
        })
      )
    } catch {
      // Hard navigation below.
    }
    window.setTimeout(() => {
      if (location.href === before) location.assign(url.href)
    }, 400)
    return
  }
  location.assign(url.href)
}
