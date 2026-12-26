import { findChannelInData, type BridgeChannel } from "./card-channel"

/**
 * Reads the channel an element references from the renderer data YouTube
 * attaches to it as JS expandos. Only works where those expandos are
 * visible: the page's main world (src/contents/ChannelBridge.ts) or, on
 * Firefox, through an isolated-world element's `wrappedJSObject`.
 */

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
function fromChannelPage(element: AnyRecord): BridgeChannel | null {
  const browse = read(() => element.closest("ytd-browse")) as AnyRecord | null | undefined
  const meta = read(() => browse?.data?.metadata?.channelMetadataRenderer) as AnyRecord | undefined
  if (!meta || typeof meta.externalId !== "string") return null
  const vanity = typeof meta.vanityChannelUrl === "string" ? meta.vanityChannelUrl : ""
  const handle = vanity.match(/\/(@[^/?#]+)/)?.[1]
  const avatar = read(() => meta.avatar?.thumbnails?.[0]?.url)
  return {
    id: meta.externalId,
    url: handle ? `/${handle}` : undefined,
    avatar: typeof avatar === "string" ? avatar : undefined,
    name: typeof meta.title === "string" ? meta.title : undefined
  }
}

function fromRenderer(element: AnyRecord): BridgeChannel {
  const sources = [
    () => element.componentProps?.data,
    () => element.rawProps?.data,
    () => element.data,
    () => element.polymerController?.__data?.data,
    () => element.__data?.data,
    () => element.closest("ytd-rich-item-renderer")?.data
  ]
  for (const source of sources) {
    const data = read(source)
    if (!data || typeof data !== "object") continue
    const found = findChannelInData(data)
    if (found.id) return found
  }
  return {}
}

const HEADER_SELECTOR = "yt-page-header-view-model, ytd-c4-tabbed-header-renderer, #channel-header"

/** `{}` when nothing is found or the data has an unknown shape. */
export function identifyChannel(element: AnyRecord): BridgeChannel {
  try {
    return element.matches(HEADER_SELECTOR) ? (fromChannelPage(element) ?? {}) : fromRenderer(element)
  } catch {
    return {}
  }
}
