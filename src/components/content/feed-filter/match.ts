
import type { Channel } from "@/hooks/useQuery/useGroups"

import { isCustomLink } from "../lib/custom-link"
import type { GroupNode } from "../lib/group-tree"
import { parseChannelIdentity } from "../lib/youtube"

/* -------------------------------------------------------------------------- */
/* Pages                                                                      */
/* -------------------------------------------------------------------------- */

export type FeedPage = "subscriptions" | "home" | "search"

type LocationLike = Pick<Location, "pathname">

/** Pages whose video lists can be filtered by group. */
export function getFeedPage(loc: LocationLike = location): FeedPage | null {
  if (loc.pathname === "/feed/subscriptions") return "subscriptions"
  if (loc.pathname === "/") return "home"
  if (loc.pathname === "/results") return "search"
  return null
}

/* -------------------------------------------------------------------------- */
/* Group matcher                                                              */
/* -------------------------------------------------------------------------- */

export interface CardChannel {
  ucId: string | null
  /** Lower-cased "@handle". */
  handle: string | null
  /** Display name as shown on the card. */
  name: string
}

export interface GroupMatcher {
  ucIds: Set<string>
  handles: Set<string>
  names: Set<string>
}

export const normalizeName = (name?: string | null) =>
  (name ?? "").normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase()

/** Channels of a group and all of its subgroups. */
export function collectGroupChannels(node: GroupNode | undefined | null): Channel[] {
  if (!node) return []
  return [...node.channels, ...node.children.flatMap(collectGroupChannels)]
}

export function findGroupNode(tree: GroupNode[], id: string): GroupNode | null {
  for (const node of tree) {
    if (node.id === id) return node
    const found = findGroupNode(node.children, id)
    if (found) return found
  }
  return null
}

export function buildGroupMatcher(channels: Channel[]): GroupMatcher {
  const matcher: GroupMatcher = { ucIds: new Set(), handles: new Set(), names: new Set() }
  for (const channel of channels) {
    if (isCustomLink(channel)) continue
    for (const value of [channel.channelId, channel.url]) {
      const { ucId, handle } = parseChannelIdentity(value)
      if (ucId) matcher.ucIds.add(ucId)
      if (handle) matcher.handles.add(handle)
    }
    const name = normalizeName(channel.name)
    if (name) matcher.names.add(name)
  }
  return matcher
}

/**
 * Whether a card's channel belongs to the group. Cards usually link channels
 * by @handle while groups usually store UC ids, so `handleMap` (handle → UC,
 * filled from page data and resolved lazily) bridges the two; the display
 * name is the last, cheap fallback.
 */
export function matchesGroup(
  card: CardChannel,
  matcher: GroupMatcher,
  handleMap: ReadonlyMap<string, string> = new Map()
): boolean {
  if (card.ucId && matcher.ucIds.has(card.ucId)) return true
  if (card.handle) {
    if (matcher.handles.has(card.handle)) return true
    const resolved = handleMap.get(card.handle)
    if (resolved && matcher.ucIds.has(resolved)) return true
  }
  const name = normalizeName(card.name)
  return !!name && matcher.names.has(name)
}

/**
 * True when a card did not match only because its handle has not been
 * resolved to a UC id yet (so resolving it could change the result).
 */
export function needsHandleResolution(
  card: CardChannel,
  matcher: GroupMatcher,
  handleMap: ReadonlyMap<string, string>
) {
  return (
    !card.ucId &&
    !!card.handle &&
    !handleMap.has(card.handle) &&
    matcher.ucIds.size > 0 &&
    !matchesGroup(card, matcher, handleMap)
  )
}

/* -------------------------------------------------------------------------- */
/* Page data                                                                  */
/* -------------------------------------------------------------------------- */

const BROWSE_PAIR =
  /"browseId":"(UC[\w-]{22})","canonicalBaseUrl":"\/(@[^"\\/?]+)"|"canonicalBaseUrl":"\/(@[^"\\/?]+)","browseId":"(UC[\w-]{22})"/g

/**
 * Extracts handle → UC pairs from YouTube's server-rendered data
 * (ytInitialData), where every channel link is a browseEndpoint carrying both
 * the UC id and the canonical "/@handle" URL.
 */
export function extractHandleMap(text: string, into = new Map<string, string>()) {
  for (const match of text.matchAll(BROWSE_PAIR)) {
    const ucId = match[1] ?? match[4]
    let handle = match[2] ?? match[3]
    try {
      handle = decodeURIComponent(handle)
    } catch {
      // Keep the raw handle.
    }
    if (ucId && handle) into.set(handle.toLowerCase(), ucId)
  }
  return into
}

/* -------------------------------------------------------------------------- */
/* Selection persistence                                                      */
/* -------------------------------------------------------------------------- */

const storageKey = (page: FeedPage) => `nestfeed:feed-filter:${page}`

export function readSelection(page: FeedPage, storage: Storage = sessionStorage) {
  try {
    return storage.getItem(storageKey(page))
  } catch {
    return null
  }
}

export function writeSelection(
  page: FeedPage,
  groupId: string | null,
  storage: Storage = sessionStorage
) {
  try {
    if (groupId) storage.setItem(storageKey(page), groupId)
    else storage.removeItem(storageKey(page))
  } catch {
    // Storage unavailable: the selection just won't survive a reload.
  }
}
