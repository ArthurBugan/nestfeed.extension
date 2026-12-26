import { useEffect, useState } from "react"

export interface FeedRect {
  top: number
  left: number
}

const MASTHEAD = "#masthead-container, ytd-masthead"
const PAGE_MANAGER = "ytd-page-manager#page-manager, ytd-page-manager"

/**
 * Where YouTube's main content area starts: below the masthead and right of
 * the guide. Reading ytd-page-manager's box (rather than hard-coding 240/72px)
 * follows the full guide, the mini guide, the overlay guide on narrow windows
 * and theater/watch layouts alike.
 */
export function readFeedRect(doc: Document = document): FeedRect {
  const masthead = doc.querySelector(MASTHEAD)?.getBoundingClientRect()
  const page = doc.querySelector(PAGE_MANAGER)?.getBoundingClientRect()
  const top = masthead && masthead.height > 0 ? Math.round(masthead.bottom) : 56
  const left = page ? Math.max(0, Math.round(page.left)) : 0
  return { top: Math.max(0, top), left }
}

export function useFeedLayout(active: boolean): FeedRect {
  const [rect, setRect] = useState<FeedRect>(() => readFeedRect())

  useEffect(() => {
    if (!active) return
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const next = readFeedRect()
        setRect((prev) => (prev.top === next.top && prev.left === next.left ? prev : next))
      })
    }
    update()

    const resize = new ResizeObserver(update)
    const page = document.querySelector(PAGE_MANAGER)
    const masthead = document.querySelector(MASTHEAD)
    if (page) resize.observe(page)
    if (masthead) resize.observe(masthead)

    // ytd-app toggles these attributes when the guide opens, collapses to the
    // mini guide or switches to the overlay drawer.
    const app = document.querySelector("ytd-app")
    const attrs = new MutationObserver(update)
    if (app)
      attrs.observe(app, {
        attributes: true,
        attributeFilter: ["guide-persistent-and-visible", "mini-guide-visible", "opened"]
      })

    window.addEventListener("resize", update)
    document.addEventListener("yt-guide-toggle", update)
    // The guide animates its width; re-measure once it settles.
    const settle = window.setInterval(update, 500)
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      attrs.disconnect()
      window.removeEventListener("resize", update)
      document.removeEventListener("yt-guide-toggle", update)
      window.clearInterval(settle)
    }
  }, [active])

  return rect
}
