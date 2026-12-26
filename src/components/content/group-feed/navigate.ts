import type { MouseEvent } from "react"

/**
 * Plain left clicks on a feed card navigate in place through YouTube's own
 * router (the `yt-navigate` event its links fire), so the player opens
 * without a full page reload. Modified clicks (new tab, etc.) keep the
 * native <a href> behaviour. If the router does not pick the event up (it
 * lives in the page's world and may ignore our detail), fall back to a
 * regular navigation.
 */
export function navigateOnYouTube(event: MouseEvent<HTMLAnchorElement>, path: string, videoId: string, isShort: boolean) {
  if (event.defaultPrevented || event.button !== 0) return
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()

  const app = document.querySelector("ytd-app")
  const before = location.href
  if (app) {
    const webPageType = isShort ? "WEB_PAGE_TYPE_SHORTS" : "WEB_PAGE_TYPE_WATCH"
    const endpoint = isShort
      ? { commandMetadata: { webCommandMetadata: { url: path, webPageType, rootVe: 37414 } }, reelWatchEndpoint: { videoId } }
      : { commandMetadata: { webCommandMetadata: { url: path, webPageType, rootVe: 3832 } }, watchEndpoint: { videoId } }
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
