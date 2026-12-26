import { BRIDGE_ATTRIBUTE, BRIDGE_EVENT, decodeBridgeValue, type BridgeChannel } from "./card-channel"

/** Fired by the main-world bridge once it is listening. */
export const BRIDGE_READY_EVENT = "nestfeed:bridge-ready"

export function isBridgeReady(doc: Document = document) {
  return doc.documentElement.hasAttribute("data-nestfeed-bridge")
}

/**
 * Asks the main-world bridge (src/contents/ChannelBridge.ts) for the channel
 * referenced by `element`'s renderer data. Returns null when the bridge isn't
 * running (Firefox MV2, Safari, or not injected yet), `{}` when it found
 * nothing.
 */
export function askBridge(element: Element): BridgeChannel | null {
  if (!isBridgeReady(element.ownerDocument)) return null
  element.removeAttribute(BRIDGE_ATTRIBUTE)
  element.dispatchEvent(new CustomEvent(BRIDGE_EVENT, { bubbles: true, composed: true }))
  const value = decodeBridgeValue(element.getAttribute(BRIDGE_ATTRIBUTE))
  element.removeAttribute(BRIDGE_ATTRIBUTE)
  return value
}

export function onBridgeReady(listener: () => void) {
  document.addEventListener(BRIDGE_READY_EVENT, listener)
  return () => document.removeEventListener(BRIDGE_READY_EVENT, listener)
}
