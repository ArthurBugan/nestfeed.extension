import { parseChannelIdentity } from "../lib/youtube"
import type { CardChannel } from "./match"

/**
 * DOM side of the feed filter. Hiding is done with an attribute plus one
 * global rule (instead of inline styles) so restoring never fights YouTube's
 * own inline styles, and a single querySelectorAll finds everything we hid.
 */
export const HIDDEN_ATTR = "nestfeed-hidden"

/** One video each: rich grid (home, subscriptions), list (search), legacy grids. */
export const CARD_SELECTOR = [
  "ytd-rich-item-renderer",
  "ytd-video-renderer",
  "ytd-grid-video-renderer",
  "ytd-compact-video-renderer"
].join(", ")

/**
 * Shelves and rows with no single channel (Shorts shelves, "Latest posts",
 * "People also watched", channel results). Hidden whole while a group is
 * selected.
 */
export const SECTION_SELECTOR = [
  "ytd-rich-section-renderer",
  "ytd-reel-shelf-renderer",
  "ytd-shelf-renderer",
  "ytd-horizontal-card-list-renderer",
  "ytd-channel-renderer",
  "grid-shelf-view-model"
].join(", ")

const CHANNEL_LINK = [
  'a[href^="/@"]',
  'a[href^="/channel/"]',
  'a[href*="youtube.com/@"]',
  'a[href*="youtube.com/channel/"]'
].join(", ")

const STYLE_ID = "nestfeed-feed-filter-style"

export function ensureHiddenStyle(doc: Document = document) {
  if (doc.getElementById(STYLE_ID)) return
  const style = doc.createElement("style")
  style.id = STYLE_ID
  style.textContent = `[${HIDDEN_ATTR}] { display: none !important; }`
  ;(doc.head ?? doc.documentElement).appendChild(style)
}

/** Reads the channel a video card links to (avatar or name link). */
export function readCardChannel(card: Element): CardChannel | null {
  const links = Array.from(card.querySelectorAll<HTMLAnchorElement>(CHANNEL_LINK))
  let ucId: string | null = null
  let handle: string | null = null
  let name = ""
  for (const link of links) {
    const identity = parseChannelIdentity(link.getAttribute("href"))
    if (!ucId && !handle && (identity.ucId || identity.handle)) {
      ucId = identity.ucId
      handle = identity.handle
    }
    const label = link.textContent?.replace(/\s+/g, " ").trim()
    if (!name && label) name = label
  }
  if (!ucId && !handle && !name) return null
  return { ucId, handle, name }
}

export interface FilterResult {
  /** Items (cards and sections) currently hidden by the filter. */
  hidden: number
  /** Cards that were evaluated. */
  total: number
}

const setHidden = (el: Element, hidden: boolean) => {
  if (hidden) {
    if (!el.hasAttribute(HIDDEN_ATTR)) el.setAttribute(HIDDEN_ATTR, "")
  } else if (el.hasAttribute(HIDDEN_ATTR)) {
    el.removeAttribute(HIDDEN_ATTR)
  }
}

/** Removes everything the filter hid inside `scope`. */
export function restoreAll(scope: ParentNode) {
  for (const el of Array.from(scope.querySelectorAll(`[${HIDDEN_ATTR}]`))) {
    el.removeAttribute(HIDDEN_ATTR)
  }
}

/**
 * Shows only the cards in `scope` whose channel passes `keep`. Cards whose
 * channel cannot be read (ads, promos) are hidden too. Idempotent: running it
 * again after YouTube appends cards only touches what changed.
 */
export function applyFeedFilter(
  scope: ParentNode,
  keep: (channel: CardChannel) => boolean
): FilterResult {
  let hidden = 0
  let total = 0

  const sections = Array.from(scope.querySelectorAll(SECTION_SELECTOR))
  for (const section of sections) {
    // A shelf nested in an already hidden shelf needs no attribute of its own.
    const insideHidden = section.parentElement?.closest(`[${HIDDEN_ATTR}]`)
    setHidden(section, !insideHidden)
    if (!insideHidden) hidden += 1
  }

  for (const card of Array.from(scope.querySelectorAll(CARD_SELECTOR))) {
    if (card.closest(SECTION_SELECTOR)) continue
    total += 1
    const channel = readCardChannel(card)
    const visible = !!channel && keep(channel)
    setHidden(card, !visible)
    if (!visible) hidden += 1
  }

  return { hidden, total }
}

/** Unique, readable channels of the visible-or-hidden cards in `scope`. */
export function readAllCardChannels(scope: ParentNode): CardChannel[] {
  const channels: CardChannel[] = []
  for (const card of Array.from(scope.querySelectorAll(CARD_SELECTOR))) {
    if (card.closest(SECTION_SELECTOR)) continue
    const channel = readCardChannel(card)
    if (channel) channels.push(channel)
  }
  return channels
}
