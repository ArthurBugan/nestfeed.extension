/**
 * The channel the current YouTube page is about (watch, Shorts or channel
 * page), read once when the palette opens.
 */
import { readHeaderChannel } from "../channel-actions/card-channel"
import { CHANNEL_HEADER_ANCHORS, getChannelHeader } from "../channel-actions/selectors"
import { getChannelInfo, getPageKind, getVideoId, type ChannelInfo } from "../lib/youtube"
import { isChannelPath } from "../channel-actions/card-channel"

const WATCH_SCOPES = ["ytd-watch-metadata #owner", "#owner.ytd-watch-metadata", "ytd-video-owner-renderer"]
const SHORTS_SCOPES = [
  "ytd-reel-video-renderer[is-active] yt-reel-channel-bar-view-model",
  "ytd-reel-video-renderer[is-active] #channel-info"
]

export interface PageChannel {
  info: ChannelInfo
  videoId: string | null
}

function first(selectors: string[], doc: Document) {
  for (const selector of selectors) {
    const el = doc.querySelector(selector)
    if (el) return el
  }
  return null
}

export function readPageChannel(loc: Pick<Location, "pathname" | "search"> = location, doc: Document = document): PageChannel | null {
  const kind = getPageKind(loc)
  if (kind === "watch" || kind === "shorts") {
    const scope = first(kind === "watch" ? WATCH_SCOPES : SHORTS_SCOPES, doc)
    const info = getChannelInfo(scope ?? doc.createElement("div"), loc, doc)
    const videoId = getVideoId(loc)
    if (!info.channelId && !videoId) return null
    return { info, videoId }
  }
  if (isChannelPath(loc.pathname)) {
    const anchor = first(CHANNEL_HEADER_ANCHORS, doc)
    const scope = anchor ? getChannelHeader(anchor) : doc.createElement("div")
    const info = readHeaderChannel(scope, loc.pathname)
    if (!info.channelId) return null
    return { info, videoId: null }
  }
  return null
}
