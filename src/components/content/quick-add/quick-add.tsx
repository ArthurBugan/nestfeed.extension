import type { PlasmoCSUIAnchor } from "plasmo"

import { useUser } from "@/hooks/useQuery/useUser"

import { ChannelQuickAddPill, useGroupsChangedRefresh } from "../channel-actions/quick-add-pill"
import { useYouTubeLocation } from "../hooks/use-youtube-location"
import { getPageKind } from "../lib/youtube"
import { useChannelInfo } from "./use-channel-info"

type Variant = "watch" | "shorts"

/**
 * "Add to group" button next to the channel on watch and Shorts pages. Only
 * rendered for signed-in users on the page type its anchor belongs to: YouTube
 * keeps hidden watch/Shorts DOM around after SPA navigation, so a mounted
 * instance may outlive its page.
 */
export function QuickAdd({ anchor }: { anchor?: PlasmoCSUIAnchor }) {
  const href = useYouTubeLocation()
  const { userData, loading } = useUser()
  const scope = anchor?.element ?? null
  const variant: Variant = scope?.closest("ytd-reel-video-renderer") ? "shorts" : "watch"

  if (loading || !userData?.email || !scope) return null
  if (getPageKind() !== variant) return null

  return <QuickAddControl scope={scope} variant={variant} href={href} />
}

function QuickAddControl({
  scope,
  variant,
  href
}: {
  scope: Element
  variant: Variant
  href: string
}) {
  useGroupsChangedRefresh()
  const channel = useChannelInfo(scope, href)
  return <ChannelQuickAddPill channel={channel} variant={variant} />
}
