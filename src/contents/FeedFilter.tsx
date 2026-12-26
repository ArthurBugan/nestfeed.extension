import cssText from "data-text:../style.css"
import type {
  PlasmoCreateShadowRoot,
  PlasmoCSConfig,
  PlasmoCSUIProps,
  PlasmoGetInlineAnchor
} from "plasmo"

import { ContentRoot } from "@/components/content/content-root"
import { FeedFilterBar } from "@/components/content/feed-filter/feed-filter-bar"
import { getFeedPage } from "@/components/content/feed-filter/match"
import { shadowRootFactory } from "@/components/content/lib/shadow-style"

/** Group chips above the Subscriptions / Home / search result lists. Top frame only. */
export const config: PlasmoCSConfig = {
  matches: ["https://youtube.com/*", "https://www.youtube.com/*"]
}

/**
 * In-flow row: Plasmo's max z-index on its shadow container would paint it
 * above the masthead's popups and the group feed view, so reset it.
 */
export const createShadowRoot: PlasmoCreateShadowRoot = shadowRootFactory(cssText, {
  hostDisplay: "block",
  extraCss: "#plasmo-shadow-container { z-index: auto !important; }"
})

/**
 * Inserted right before the list of cards, inside the current (visible)
 * browse/search page. YouTube keeps previous pages in the DOM with [hidden],
 * so the selectors skip those. Called on every DOM mutation: selectors only.
 */
const ANCHORS = {
  subscriptions: 'ytd-browse[page-subtype="subscriptions"]:not([hidden]) ytd-rich-grid-renderer > #contents',
  home: 'ytd-browse[page-subtype="home"]:not([hidden]) ytd-rich-grid-renderer > #contents',
  search: "ytd-search:not([hidden]) ytd-section-list-renderer > #contents"
} as const

export const getInlineAnchor: PlasmoGetInlineAnchor = () => {
  const page = getFeedPage()
  if (!page) return null
  const element = document.querySelector(ANCHORS[page])
  return element ? { element, insertPosition: "beforebegin" } : null
}

export default function FeedFilterContent({ anchor }: PlasmoCSUIProps) {
  return (
    <ContentRoot name="feed-filter" cssText={cssText} className="w-full">
      <FeedFilterBar anchor={anchor} />
    </ContentRoot>
  )
}
