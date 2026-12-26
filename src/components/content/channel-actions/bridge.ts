import { identifyChannel } from "./bridge-identify"
import {
  BRIDGE_ATTRIBUTE,
  BRIDGE_EVENT,
  decodeBridgeValue,
  encodeBridgeValue,
  type BridgeChannel
} from "./card-channel"

/** Fired by the main-world bridge once it is listening. */
export const BRIDGE_READY_EVENT = "nestfeed:bridge-ready"

export function isBridgeReady(doc: Document = document) {
  return doc.documentElement.hasAttribute("data-nestfeed-bridge")
}

/**
 * Firefox only: content scripts can see the page's JS expandos through the
 * `wrappedJSObject` Xray waiver, so the main-world bridge isn't needed.
 * Returns undefined in other browsers.
 */
function waived(element: Element): Record<string, any> | undefined {
  try {
    const raw = (element as Element & { wrappedJSObject?: Record<string, any> }).wrappedJSObject
    return raw && typeof raw === "object" ? raw : undefined
  } catch {
    return undefined
  }
}

/**
 * Asks for the channel referenced by `element`'s renderer data: through the
 * main-world bridge (src/contents/ChannelBridge.ts) when it is running,
 * else directly via `wrappedJSObject` on Firefox. Returns null when neither
 * is available (Chrome/Safari before the bridge is injected), `{}` when
 * nothing was found.
 */
export function askBridge(element: Element): BridgeChannel | null {
  if (isBridgeReady(element.ownerDocument)) {
    element.removeAttribute(BRIDGE_ATTRIBUTE)
    element.dispatchEvent(new CustomEvent(BRIDGE_EVENT, { bubbles: true, composed: true }))
    const value = decodeBridgeValue(element.getAttribute(BRIDGE_ATTRIBUTE))
    element.removeAttribute(BRIDGE_ATTRIBUTE)
    return value
  }
  const raw = waived(element)
  if (!raw) return null
  // Round-trip through the wire format: copies the strings out of the page
  // compartment and applies the same validation as the bridge answer.
  return decodeBridgeValue(encodeBridgeValue(identifyChannel(raw)))
}

export function onBridgeReady(listener: () => void) {
  document.addEventListener(BRIDGE_READY_EVENT, listener)
  return () => document.removeEventListener(BRIDGE_READY_EVENT, listener)
}
