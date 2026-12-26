import type { MouseEvent } from "react"

type Endpoint = Record<string, unknown>

/** Plain left click (modified clicks keep the native <a href> behaviour). */
const isPlainClick = (event: MouseEvent<HTMLElement>) =>
  !event.defaultPrevented &&
  event.button === 0 &&
  !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)

/**
 * Navigates in place through YouTube's own router (the `yt-navigate` event
 * its links fire), so the page changes without a full reload. If the router
 * does not pick the event up (it lives in the page's world and may ignore our
 * detail), fall back to a regular navigation.
 */
function navigate(path: string, endpoint: Endpoint) {
  const app = document.querySelector("ytd-app")
  const before = location.href
  if (app) {
    try {
      app.dispatchEvent(
        new CustomEvent("yt-navigate", { bubbles: true, composed: true, detail: { endpoint } })
      )
    } catch {
      // Fall through to the hard navigation below.
    }
  }
  window.setTimeout(() => {
    if (location.href === before) location.assign(path)
  }, 400)
}

/** Opens a video from a feed card (watch page or Shorts player). */
export function navigateOnYouTube(event: MouseEvent<HTMLAnchorElement>, path: string, videoId: string, isShort: boolean) {
  if (!isPlainClick(event)) return
  event.preventDefault()
  const webPageType = isShort ? "WEB_PAGE_TYPE_SHORTS" : "WEB_PAGE_TYPE_WATCH"
  navigate(
    path,
    isShort
      ? { commandMetadata: { webCommandMetadata: { url: path, webPageType, rootVe: 37414 } }, reelWatchEndpoint: { videoId } }
      : { commandMetadata: { webCommandMetadata: { url: path, webPageType, rootVe: 3832 } }, watchEndpoint: { videoId } }
  )
}

/**
 * Opens a channel page. With a UC id YouTube's router navigates in place;
 * handles go through a normal navigation (the router needs the browse id).
 */
export function navigateToChannel(event: MouseEvent<HTMLAnchorElement>, path: string, ucId: string | null) {
  if (!isPlainClick(event)) return
  event.preventDefault()
  if (!ucId) {
    location.assign(path)
    return
  }
  navigate(path, {
    commandMetadata: { webCommandMetadata: { url: path, webPageType: "WEB_PAGE_TYPE_CHANNEL", rootVe: 3611 } },
    browseEndpoint: { browseId: ucId, canonicalBaseUrl: path }
  })
}
