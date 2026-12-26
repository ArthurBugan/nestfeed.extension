/**
 * Page-wide tracking of link drags (YouTube video cards, channel links, links
 * dragged in from other tabs), so the guide section can present itself as a
 * drop target while one is in progress. Installed once per content script
 * (src/contents/Sidebar.tsx), outside React: the drag can start anywhere on
 * the page, before or without the guide section being mounted.
 */
import { useSyncExternalStore } from "react"

import { askBridge } from "../channel-actions/bridge"
import { readCardChannel } from "../channel-actions/card-channel"
import { CARD_SELECTOR, isIgnoredCard } from "../channel-actions/selectors"
import { CHANNEL_DRAG_MIME, GUIDE_DRAG_MIME } from "../lib/youtube-drop"
import { EMPTY_CHANNEL, parseChannelIdentity, type ChannelInfo } from "../lib/youtube"
import { openFullGuide } from "./guide-dom"

const OUR_HOSTS = new Set(["nestfeed-sidebar", "nestfeed-mini-guide"])
/**
 * No dragover for this long means the drag ended or left the window. Browsers
 * repeat dragover at least every 350ms (±200ms) while the pointer rests.
 */
const IDLE_MS = 1200
/** Hovering the left edge this long opens a closed guide. */
const EDGE_OPEN_MS = 500
const EDGE_PX = 80

let active = false
const listeners = new Set<() => void>()

function setActive(next: boolean) {
  if (active === next) return
  active = next
  listeners.forEach((listener) => listener())
}

export function isLinkDragActive() {
  return active
}

/** True while a link (not one of our own guide rows) is being dragged over the page. */
export function useLinkDragActive() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => active,
    () => false
  )
}

/** Drag types worth offering the guide as a target for. */
export function isLinkDrag(types: readonly string[] | DOMStringList | undefined | null) {
  if (!types) return false
  const list = Array.from(types as ArrayLike<string>)
  if (list.includes(GUIDE_DRAG_MIME)) return false
  return list.includes(CHANNEL_DRAG_MIME) || list.includes("text/uri-list")
}

const CHANNEL_LINK = 'a[href^="/@"], a[href^="/channel/UC"]'

/** Channel behind the element a drag starts on: a video card, or a channel link/avatar. */
export function channelForDragSource(target: Element): ChannelInfo | null {
  const card = target.closest(CARD_SELECTOR)
  if (card && !isIgnoredCard(card)) {
    const info = readCardChannel(card, askBridge(card))
    if (info.channelId) return info
  }
  const link = target.closest<HTMLAnchorElement>(CHANNEL_LINK)
  if (link) {
    const identity = parseChannelIdentity(link.getAttribute("href"))
    if (!identity.ucId && !identity.handle) return null
    const name = link.textContent?.replace(/\s+/g, " ").trim() ?? ""
    const avatar = link.querySelector("img")?.getAttribute("src") ?? ""
    return {
      ...EMPTY_CHANNEL,
      ...identity,
      channelId: identity.ucId ?? identity.handle ?? "",
      channelName: name.length < 100 ? name : "",
      thumbnail: avatar.startsWith("//") ? `https:${avatar}` : avatar,
      channelUrl: link.getAttribute("href") ?? ""
    }
  }
  return null
}

let installed = false

export function installLinkDragTracking(doc: Document = document) {
  if (installed) return
  installed = true

  let idle = 0
  let edgeSince = 0
  const stop = () => {
    window.clearTimeout(idle)
    edgeSince = 0
    setActive(false)
  }

  doc.addEventListener(
    "dragstart",
    (event) => {
      const path = event.composedPath()
      if (path.some((node) => node instanceof Element && OUR_HOSTS.has(node.id))) return
      const origin = path[0]
      if (!(origin instanceof Element) || !event.dataTransfer) return
      try {
        const info = channelForDragSource(origin)
        // Adds to the link data the browser already put there (text/uri-list).
        if (info) event.dataTransfer.setData(CHANNEL_DRAG_MIME, JSON.stringify(info))
      } catch {
        // Identification is best effort; the URL still works as a fallback.
      }
    },
    true
  )

  const onOver = (event: DragEvent) => {
    if (!isLinkDrag(event.dataTransfer?.types)) return
    setActive(true)
    window.clearTimeout(idle)
    idle = window.setTimeout(stop, IDLE_MS)

    if (event.type !== "dragover") return
    if (event.clientX <= EDGE_PX) {
      edgeSince ||= Date.now()
      if (Date.now() - edgeSince >= EDGE_OPEN_MS) {
        edgeSince = Number.POSITIVE_INFINITY
        openFullGuide()
      }
    } else {
      edgeSince = 0
    }
  }
  doc.addEventListener("dragenter", onOver, true)
  doc.addEventListener("dragover", onOver, true)
  // Leaving the window (a drag from another tab going back): relatedTarget is null.
  doc.addEventListener(
    "dragleave",
    (event) => {
      if (event.relatedTarget) return
      const { clientX: x, clientY: y } = event
      if (x <= 0 || y <= 0 || x >= window.innerWidth || y >= window.innerHeight) stop()
    },
    true
  )
  // Let the drop reach the row under the pointer before the section re-renders.
  doc.addEventListener(
    "drop",
    () => {
      window.clearTimeout(idle)
      idle = window.setTimeout(stop, 100)
    },
    true
  )
  doc.addEventListener("dragend", stop, true)
}
