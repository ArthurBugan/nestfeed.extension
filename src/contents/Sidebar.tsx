import cssText from "data-text:../style.css"
import type {
  PlasmoCreateShadowRoot,
  PlasmoCSConfig,
  PlasmoCSUIProps,
  PlasmoGetInlineAnchorList,
  PlasmoGetShadowHostId
} from "plasmo"

import { ContentRoot } from "@/components/content/content-root"
import { shadowRootFactory } from "@/components/content/lib/shadow-style"
import {
  findGuideAnchor,
  findMiniGuideAnchor,
  mountKindOf,
  type GuideAnchor
} from "@/components/content/sidebar/guide-dom"
import { installLinkDragTracking } from "@/components/content/sidebar/link-drag"
import { MiniGuideEntry } from "@/components/content/sidebar/mini-guide-entry"
import { NestfeedSidebar } from "@/components/content/sidebar/nestfeed-sidebar"

export const config: PlasmoCSConfig = {
  matches: ["https://youtube.com/*", "https://www.youtube.com/*"],
  all_frames: false
}

// Video cards / channel links dragged anywhere on the page can be dropped on a group.
if (typeof document !== "undefined") installLinkDragTracking()

export const createShadowRoot: PlasmoCreateShadowRoot = shadowRootFactory(cssText, {
  hostDisplay: "block"
})

/** One host per mount point; Plasmo checks "already mounted" by host id. */
export const getShadowHostId: PlasmoGetShadowHostId = (anchor) =>
  mountKindOf(anchor?.element) === "mini" ? "nestfeed-mini-guide" : "nestfeed-sidebar"

/**
 * Plasmo re-runs the anchor lookup on every DOM mutation (and every ~142ms),
 * keyed by the returned element. Pinning the first anchor found per mount
 * point means a section is never mounted twice if a different element starts
 * matching later (YouTube re-renders the guide on navigation and sign-in
 * changes); it moves only if the pinned anchor leaves the document.
 */
const pinned: Record<"guide" | "mini", GuideAnchor | null> = { guide: null, mini: null }

function pin(kind: keyof typeof pinned, find: () => GuideAnchor | null) {
  if (pinned[kind]?.element.isConnected) return pinned[kind]
  return (pinned[kind] = find())
}

export const getInlineAnchorList: PlasmoGetInlineAnchorList = () =>
  [pin("guide", () => findGuideAnchor()), pin("mini", () => findMiniGuideAnchor())].filter(
    (anchor): anchor is GuideAnchor => anchor !== null
  )

export default function SidebarContent({ anchor }: PlasmoCSUIProps) {
  const mini = mountKindOf(anchor?.element) === "mini"
  return (
    <ContentRoot
      name={mini ? "mini-guide" : "sidebar"}
      cssText={cssText}
      className="w-full">
      {mini ? <MiniGuideEntry /> : <NestfeedSidebar />}
    </ContentRoot>
  )
}
