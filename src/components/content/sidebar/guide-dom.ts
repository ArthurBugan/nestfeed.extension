/**
 * Where the sidebar mounts inside YouTube's guide, and the few interactions it
 * has with YouTube's own chrome. Pure DOM helpers (no React) so they can be
 * unit tested against static markup.
 */

import { OPEN_GROUP_FEED_EVENT, type OpenGroupFeedDetail } from "../lib/events"

export type GuideMount = "guide" | "mini"

export interface GuideAnchor {
  element: Element
  insertPosition: "afterend" | "beforeend"
}

/**
 * Full guide: our section goes right after the first guide section
 * (Home / Shorts / Subscriptions), as a sibling, so it reads as its own
 * section in both the signed-out guide (one section) and the signed-in guide
 * ("You", "Subscriptions", "Explore"…). Older layouts without sections fall
 * back to the end of the first item list.
 */
export function findGuideAnchor(root: ParentNode = document): GuideAnchor | null {
  const section = root.querySelector(
    "ytd-guide-renderer #sections > ytd-guide-section-renderer"
  )
  if (section) return { element: section, insertPosition: "afterend" }
  const items = root.querySelector("ytd-guide-renderer #items")
  if (items) return { element: items, insertPosition: "beforeend" }
  return null
}

/**
 * Mini guide (collapsed rail): our entry goes after "Subscriptions", or at the
 * end of the rail when that entry is not there.
 */
export function findMiniGuideAnchor(root: ParentNode = document): GuideAnchor | null {
  const mini = root.querySelector("ytd-mini-guide-renderer")
  if (!mini) return null
  const subscriptions = mini.querySelector(
    'a[href="/feed/subscriptions"]'
  )?.closest("ytd-mini-guide-entry-renderer")
  if (subscriptions) return { element: subscriptions, insertPosition: "afterend" }
  const items = mini.querySelector("#items")
  return items ? { element: items, insertPosition: "beforeend" } : null
}

export const mountKindOf = (element: Element | null | undefined): GuideMount =>
  element?.closest("ytd-mini-guide-renderer") ? "mini" : "guide"

/** How YouTube draws rail entries right now: icon-only pills or icon + label tiles. */
export function readMiniGuideStyle(entry: Element | null | undefined) {
  const sibling =
    entry?.closest("ytd-mini-guide-renderer")?.querySelector("ytd-mini-guide-entry-renderer") ??
    null
  return {
    labels: !!sibling && !sibling.hasAttribute("no-labels")
  }
}

/** Whether an element draws a visible top/bottom border (YouTube's section dividers). */
export function hasBorder(element: Element | null, side: "top" | "bottom") {
  if (!element) return false
  const style = getComputedStyle(element)
  const width = side === "top" ? style.borderTopWidth : style.borderBottomWidth
  const kind = side === "top" ? style.borderTopStyle : style.borderBottomStyle
  return parseFloat(width) > 0 && kind !== "none"
}

/**
 * Dividers our section needs so there is exactly one line between it and its
 * neighbours, whether or not YouTube already draws one on them.
 */
export function sectionDividers(host: Element | null) {
  if (!host) return { top: true, bottom: false }
  const prev = host.previousElementSibling
  const next = host.nextElementSibling
  return {
    top: !!prev && !hasBorder(prev, "bottom"),
    bottom: !!next && !hasBorder(next, "top")
  }
}

/** Opens YouTube's full guide (persistent guide or drawer) via its own menu button. */
export function openFullGuide() {
  const app = document.querySelector("ytd-app")
  const drawer = document.querySelector("tp-yt-app-drawer#guide")
  const fullVisible =
    app?.hasAttribute("guide-persistent-and-visible") || drawer?.hasAttribute("opened")
  if (fullVisible) return false
  const button = document.querySelector<HTMLElement>(
    "ytd-masthead #guide-button button, ytd-masthead #guide-button, #guide-button"
  )
  button?.click()
  return !!button
}

/**
 * Asks the group feed (another content script) to open. Returns whether a
 * listener handled it (called `preventDefault()`), so callers can fall back.
 */
export function requestGroupFeed(groupId: string) {
  const event = new CustomEvent<OpenGroupFeedDetail>(OPEN_GROUP_FEED_EVENT, {
    detail: { groupId },
    cancelable: true
  })
  document.dispatchEvent(event)
  return event.defaultPrevented
}
