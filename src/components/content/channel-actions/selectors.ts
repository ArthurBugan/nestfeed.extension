/**
 * Where Nestfeed's channel actions go in YouTube's markup. YouTube ships two
 * generations side by side: Polymer renderers (ytd-*) and the newer
 * view-model lockups (yt-lockup-view-model, class names like
 * `ytLockupViewModelContentImage`, previously `yt-lockup-view-model-wiz__…`).
 * Every lookup lists both, newest first.
 */

/** Video cards: home grid, search results, watch-page related list, channel tabs. */
export const CARD_SELECTOR = [
  "yt-lockup-view-model",
  "ytd-video-renderer",
  "ytd-compact-video-renderer",
  "ytd-grid-video-renderer",
  "ytd-rich-grid-media"
].join(",")

/** Cards in these containers are skipped (player end screens, Shorts shelves, menus). */
const IGNORED_CONTAINERS =
  "#movie_player, ytd-miniplayer, ytd-reel-shelf-renderer, ytd-rich-shelf-renderer[is-shorts], tp-yt-iron-dropdown, ytd-playlist-panel-renderer"

export function isIgnoredCard(card: Element) {
  return !!card.closest(IGNORED_CONTAINERS)
}

/** Thumbnail box the hover "+" button is positioned in. */
export function getThumbnailSlot(card: Element): HTMLElement | null {
  return (
    card.querySelector<HTMLElement>(
      'a[class*="ContentImage"], a[class*="content-image"], a.yt-lockup-view-model-wiz__content-image'
    ) ??
    card.querySelector<HTMLElement>("ytd-thumbnail a#thumbnail") ??
    card.querySelector<HTMLElement>("ytd-thumbnail") ??
    card.querySelector<HTMLElement>("yt-thumbnail-view-model")?.closest("a") ??
    null
  )
}

export interface BadgeSlot {
  /** Element the badge is inserted next to. */
  element: Element
  position: InsertPosition
}

/** Where the group badge goes: right after the channel name. */
export function getBadgeSlot(card: Element): BadgeSlot | null {
  // Polymer renderers: after <ytd-channel-name>.
  const channelName =
    card.querySelector("#channel-info ytd-channel-name") ??
    card.querySelector("#byline-container ytd-channel-name") ??
    card.querySelector("ytd-channel-name")
  if (channelName) return { element: channelName, position: "afterend" }

  // View-model lockups: end of the first metadata row (channel name, verified badge).
  const row = card.querySelector(
    'yt-content-metadata-view-model [class*="MetadataRow"], yt-content-metadata-view-model .yt-content-metadata-view-model-wiz__metadata-row'
  )
  if (row) return { element: row, position: "beforeend" }
  return null
}

/**
 * Channel header action rows, on channel pages only. YouTube keeps previous
 * pages' <ytd-browse> around (hidden) after SPA navigation.
 */
export const CHANNEL_HEADER_ANCHORS = [
  'ytd-browse[page-subtype="channels"]:not([hidden]) yt-page-header-view-model yt-flexible-actions-view-model',
  'ytd-browse[page-subtype="channels"]:not([hidden]) #channel-header #buttons',
  'ytd-browse[page-subtype="channels"]:not([hidden]) ytd-c4-tabbed-header-renderer #buttons'
]

/** The header itself (scope for reading the page's channel). */
export function getChannelHeader(anchor: Element): Element {
  return (
    anchor.closest("yt-page-header-view-model, ytd-c4-tabbed-header-renderer, #channel-header") ??
    anchor
  )
}

/** Search results: channel cards' button row (Subscribe). */
export const CHANNEL_RENDERER_ANCHOR = "ytd-search ytd-channel-renderer #buttons"
