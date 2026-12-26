import cssText from "data-text:../style.css"
import type {
  PlasmoCreateShadowRoot,
  PlasmoCSConfig,
  PlasmoGetShadowHostId
} from "plasmo"

import { ContentRoot } from "@/components/content/content-root"
import { GroupFeedView } from "@/components/content/group-feed/group-feed-view"
import { useGroupFeedRoute } from "@/components/content/group-feed/use-group-feed-route"
import { shadowRootFactory } from "@/components/content/lib/shadow-style"

/**
 * Group feed: a full-width page of the latest uploads from every channel in a
 * group, opened by `nestfeed:open-group-feed` (sidebar, feed filter bar) or a
 * `#nestfeed-group=<id>` deep link. Top frame only.
 */
export const config: PlasmoCSConfig = {
  matches: ["https://youtube.com/*", "https://www.youtube.com/*"]
}

export const getShadowHostId: PlasmoGetShadowHostId = () => "nestfeed-group-feed"

/**
 * Plasmo pins its shadow container at the maximum z-index, which would put
 * the view above YouTube's own popups (account menu, notifications, overlay
 * guide). Drop it just under the masthead's layers instead.
 */
export const createShadowRoot: PlasmoCreateShadowRoot = shadowRootFactory(cssText, {
  extraCss: "#plasmo-shadow-container { z-index: 2019 !important; }"
})

function GroupFeedApp() {
  const { groupId, close } = useGroupFeedRoute()
  if (!groupId) return null
  return <GroupFeedView key={groupId} groupId={groupId} onClose={close} />
}

export default function GroupFeedContent() {
  return (
    <ContentRoot name="group-feed" cssText={cssText}>
      <GroupFeedApp />
    </ContentRoot>
  )
}
