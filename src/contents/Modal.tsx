import cssText from "data-text:../style.css"
import type { PlasmoCSConfig } from "plasmo"

import { AddWebsiteLauncher } from "@/components/content/add-website/add-website"
import { OPEN_ADD_WEBSITE_EVENT } from "@/components/content/lib/events"

/**
 * "Save page to a group" dialog (⌘/Ctrl+Shift+1). No anchor, so Plasmo mounts
 * one empty host per page; the dialog renders into its own overlay root (which
 * carries the stylesheet), so no getStyle is needed here.
 */
export const config: PlasmoCSConfig = {
  matches: [
    "https://nestfeed.app/*",
    "https://www.youtube.com/*",
    "https://youtube.com/*"
  ]
}

/** Kept for compatibility with the previous module API. */
export const openModal = () =>
  document.dispatchEvent(new CustomEvent(OPEN_ADD_WEBSITE_EVENT))

export default function AddWebsiteContent() {
  return <AddWebsiteLauncher cssText={cssText} />
}
