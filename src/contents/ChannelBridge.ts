import type { PlasmoCSConfig } from "plasmo"

import {
  BRIDGE_ATTRIBUTE,
  BRIDGE_EVENT,
  encodeBridgeValue,
  findChannelInData,
  type BridgeChannel
} from "@/components/content/channel-actions/card-channel"
import { BRIDGE_READY_EVENT } from "@/components/content/channel-actions/bridge"

/**
 * Main-world helper. Content scripts run in an isolated world and can't see
 * the renderer data YouTube attaches to its elements, and some cards (the
 * watch page's related videos) render the channel as plain text with no link.
 * When the isolated world dispatches `nestfeed:identify` on an element, this
 * reads that element's data and writes the channel it references to a
 * `data-nestfeed-channel` attribute (DOM attributes are shared by both
 * worlds). Dispatch is synchronous, so the answer is there when
 * dispatchEvent returns. Nothing else runs here.
 */
export const config: PlasmoCSConfig = {
  matches: ["https://youtube.com/*", "https://www.youtube.com/*"],
  world: "MAIN",
  all_frames: false
}

type AnyRecord = Record<string, any>

const read = (getter: () => unknown) => {
  try {
    const value = getter()
    return typeof value === "function" ? (value as () => unknown)() : value
  } catch {
    return undefined
  }
}

/** Channel page: the browse response's channel metadata. */
function fromChannelPage(element: Element): BridgeChannel | null {
  const browse = element.closest("ytd-browse") as (Element & AnyRecord) | null
  const meta = read(() => browse?.data?.metadata?.channelMetadataRenderer) as AnyRecord | undefined
  if (!meta?.externalId) return null
  const vanity = typeof meta.vanityChannelUrl === "string" ? meta.vanityChannelUrl : ""
  const handle = vanity.match(/\/(@[^/?#]+)/)?.[1]
  return {
    id: meta.externalId,
    url: handle ? `/${handle}` : undefined,
    avatar: meta.avatar?.thumbnails?.[0]?.url,
    name: typeof meta.title === "string" ? meta.title : undefined
  }
}

function fromRenderer(element: Element & AnyRecord): BridgeChannel {
  const sources = [
    () => element.componentProps?.data,
    () => element.rawProps?.data,
    () => element.data,
    () => element.polymerController?.__data?.data,
    () => element.__data?.data,
    () => (element.closest("ytd-rich-item-renderer") as AnyRecord | null)?.data
  ]
  for (const source of sources) {
    const data = read(source)
    if (!data || typeof data !== "object") continue
    const found = findChannelInData(data)
    if (found.id) return found
  }
  return {}
}

function identify(event: Event) {
  const element = event.target as (Element & AnyRecord) | null
  if (!element || typeof element.setAttribute !== "function") return
  let value: BridgeChannel = {}
  try {
    value = element.matches("yt-page-header-view-model, ytd-c4-tabbed-header-renderer, #channel-header")
      ? (fromChannelPage(element) ?? {})
      : fromRenderer(element)
  } catch {
    // Unknown data shape: answer "nothing found" so the caller falls back.
  }
  element.setAttribute(BRIDGE_ATTRIBUTE, encodeBridgeValue(value))
}

const flag = "__nestfeedBridge"
const globals = window as unknown as AnyRecord
if (!globals[flag]) {
  globals[flag] = true
  document.addEventListener(BRIDGE_EVENT, identify, true)
  document.documentElement.setAttribute("data-nestfeed-bridge", "1")
  document.dispatchEvent(new CustomEvent(BRIDGE_READY_EVENT))
}
