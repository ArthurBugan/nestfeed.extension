import { useEffect } from "react"

export const FEED_OPEN_ATTR = "nestfeed-feed-open"
const STYLE_ID = "nestfeed-feed-open-style"

/**
 * While the group feed is open, YouTube's own page content is hidden instead
 * of being painted under the feed. Stacking alone is not enough: the home
 * chip bar and other sticky headers are `position: fixed` with z-index
 * 2000–2020 (the masthead's range), so they would show through a feed layered
 * below the masthead. `visibility` keeps the page's layout and scroll position
 * so closing the feed restores it exactly.
 */
export const FEED_OPEN_CSS = `html[${FEED_OPEN_ATTR}] ytd-page-manager { visibility: hidden !important; }`

export function setPageCovered(covered: boolean, doc: Document = document) {
  if (covered) {
    if (!doc.getElementById(STYLE_ID)) {
      const style = doc.createElement("style")
      style.id = STYLE_ID
      style.textContent = FEED_OPEN_CSS
      ;(doc.head ?? doc.documentElement).appendChild(style)
    }
    doc.documentElement.setAttribute(FEED_OPEN_ATTR, "")
  } else {
    doc.documentElement.removeAttribute(FEED_OPEN_ATTR)
  }
}

export function usePageCover(active: boolean) {
  useEffect(() => {
    if (!active) return
    setPageCovered(true)
    return () => setPageCovered(false)
  }, [active])
}
