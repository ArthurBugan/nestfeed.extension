import cssText from "data-text:../style.css"
import type { PlasmoCSConfig, PlasmoRender } from "plasmo"
import { createRoot } from "react-dom/client"

import { ChannelActionsApp } from "@/components/content/channel-actions/channel-actions-app"
import { ContentRoot } from "@/components/content/content-root"

/**
 * Channel actions across YouTube (channel headers, search channel cards,
 * group badges and hover "+" on video cards). One React root drives them all:
 * it doesn't use Plasmo's anchor observer (which re-queries on every mutation
 * and every 142ms); the card scanner batches its own work.
 */
export const config: PlasmoCSConfig = {
  matches: ["https://youtube.com/*", "https://www.youtube.com/*"],
  all_frames: false
}

export const render: PlasmoRender<unknown> = async ({ createRootContainer }) => {
  const container = await createRootContainer({ element: document.documentElement, type: "overlay" })
  createRoot(container).render(
    <ContentRoot name="channel-actions" cssText={cssText}>
      <ChannelActionsApp cssText={cssText} />
    </ContentRoot>
  )
}

export default function ChannelActions() {
  return null
}
