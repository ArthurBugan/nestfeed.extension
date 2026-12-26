import type { PlasmoCSConfig } from "plasmo"

import { BRIDGE_READY_EVENT } from "@/components/content/channel-actions/bridge"
import { identifyChannel } from "@/components/content/channel-actions/bridge-identify"
import {
  BRIDGE_ATTRIBUTE,
  BRIDGE_EVENT,
  encodeBridgeValue
} from "@/components/content/channel-actions/card-channel"

/**
 * Main-world helper. Content scripts run in an isolated world and can't see
 * the renderer data YouTube attaches to its elements, and some cards (the
 * watch page's related videos) render the channel as plain text with no link.
 * When the isolated world dispatches `nestfeed:identify` on an element, this
 * reads that element's data and writes the channel it references to a
 * `data-nestfeed-channel` attribute (DOM attributes are shared by both
 * worlds). Dispatch is synchronous, so the answer is there when
 * dispatchEvent returns. Nothing else runs here.
 *
 * Plasmo registers MAIN-world scripts from the background with
 * scripting.registerContentScripts (Chrome 102+, Firefox 128+, Safari
 * 16.4+). Where that is unavailable, or in tabs that loaded before the
 * registration, the isolated world falls back (see bridge.ts).
 */
export const config: PlasmoCSConfig = {
  matches: ["https://youtube.com/*", "https://www.youtube.com/*"],
  world: "MAIN",
  all_frames: false
}

function identify(event: Event) {
  const element = event.target as Element | null
  if (!element || typeof element.setAttribute !== "function") return
  element.setAttribute(BRIDGE_ATTRIBUTE, encodeBridgeValue(identifyChannel(element)))
}

const flag = "__nestfeedBridge"
const globals = window as unknown as Record<string, unknown>
if (!globals[flag]) {
  globals[flag] = true
  document.addEventListener(BRIDGE_EVENT, identify, true)
  document.documentElement.setAttribute("data-nestfeed-bridge", "1")
  document.dispatchEvent(new CustomEvent(BRIDGE_READY_EVENT))
}
