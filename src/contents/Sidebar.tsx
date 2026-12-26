import cssText from "data-text:../style.css"
import type {
  PlasmoCSConfig,
  PlasmoGetInlineAnchor,
  PlasmoGetShadowHostId
} from "plasmo"

import { ContentRoot } from "@/components/content/content-root"
import { createShadowStyle } from "@/components/content/lib/shadow-style"
import { NestfeedSidebar } from "@/components/content/sidebar/nestfeed-sidebar"

export const config: PlasmoCSConfig = {
  matches: ["https://youtube.com/*", "https://www.youtube.com/*"],
  all_frames: true
}

export const getStyle = () => createShadowStyle(cssText, { hostDisplay: "block" })

const HOST_ID = "nestfeed-sidebar"
export const getShadowHostId: PlasmoGetShadowHostId = () => HOST_ID

/** Mounted right after the second entry (Shorts) of the guide's first section. */
const ANCHOR_SELECTORS = [
  "ytd-guide-renderer ytd-guide-entry-renderer:nth-child(2)",
  "ytd-guide-entry-renderer:nth-child(2)"
]

let pinnedAnchor: Element | null = null

/**
 * Plasmo re-runs this on every DOM mutation (and every ~142ms), keyed by the
 * returned element. Pinning the first anchor found means the section is never
 * mounted twice if a different element starts matching later (YouTube
 * re-renders the guide on navigation and sign-in changes); it moves only if
 * the pinned anchor leaves the document.
 */
export const getInlineAnchor: PlasmoGetInlineAnchor = () => {
  if (pinnedAnchor?.isConnected) return pinnedAnchor
  pinnedAnchor = null
  for (const selector of ANCHOR_SELECTORS) {
    const element = document.querySelector(selector)
    if (element) return (pinnedAnchor = element)
  }
  return null
}

export default function SidebarContent() {
  return (
    <ContentRoot name="sidebar" cssText={cssText} className="w-full">
      <NestfeedSidebar />
    </ContentRoot>
  )
}
