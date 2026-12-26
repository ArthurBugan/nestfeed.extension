import cssText from "data-text:../style.css"
import type {
  PlasmoCreateShadowRoot,
  PlasmoCSConfig,
  PlasmoCSUIProps,
  PlasmoGetInlineAnchor
} from "plasmo"

import { ContentRoot } from "@/components/content/content-root"
import { shadowRootFactory } from "@/components/content/lib/shadow-style"
import { getPageKind } from "@/components/content/lib/youtube"
import { QuickAdd } from "@/components/content/quick-add/quick-add"

export const config: PlasmoCSConfig = {
  matches: ["https://youtube.com/*", "https://www.youtube.com/*"],
  all_frames: false
}

export const createShadowRoot: PlasmoCreateShadowRoot = shadowRootFactory(cssText)

/** Watch page: appended to the owner row, right after Subscribe/Join. */
const WATCH_ANCHORS = [
  { selector: "ytd-watch-metadata #owner", insertPosition: "beforeend" },
  { selector: "#owner.ytd-watch-metadata", insertPosition: "beforeend" },
  { selector: "ytd-video-owner-renderer", insertPosition: "afterend" }
] as const

/** Shorts: appended to the active reel's channel bar. */
const SHORTS_ANCHORS = [
  "ytd-reel-video-renderer[is-active] yt-reel-channel-bar-view-model",
  "ytd-reel-video-renderer[is-active] #channel-info"
]

/**
 * Called by Plasmo on every DOM mutation, so it only runs cheap selectors and
 * never sleeps. Returning null off watch/Shorts pages means nothing is mounted
 * there (previously it fell back to <body>, mounting a stray copy that never
 * went away). Each anchor element is mounted once; YouTube reuses the watch
 * owner row across videos, and the component re-reads the channel on
 * `yt-navigate-finish`.
 */
export const getInlineAnchor: PlasmoGetInlineAnchor = () => {
  const kind = getPageKind()
  if (kind === "watch") {
    for (const { selector, insertPosition } of WATCH_ANCHORS) {
      const element = document.querySelector(selector)
      if (element) return { element, insertPosition }
    }
  }
  if (kind === "shorts") {
    for (const selector of SHORTS_ANCHORS) {
      const element = document.querySelector(selector)
      if (element) return { element, insertPosition: "beforeend" }
    }
  }
  return null
}

export default function QuickAddButton({ anchor }: PlasmoCSUIProps) {
  return (
    <ContentRoot name="quick-add" cssText={cssText} className="flex items-center">
      <QuickAdd anchor={anchor} />
    </ContentRoot>
  )
}
