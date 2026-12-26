import { useEffect, useMemo, useState } from "react"

import { resolveHandle, type ChannelInfo } from "../lib/youtube"
import { channelFromOembed } from "./card-channel"

const oembedCache = new Map<string, Promise<ReturnType<typeof channelFromOembed>>>()

/**
 * Channel of a video via YouTube's public oEmbed endpoint (a few hundred
 * bytes of JSON). Last-resort fallback when neither the card markup nor the
 * main-world bridge identified the channel.
 */
export function resolveVideoChannel(videoId: string) {
  let pending = oembedCache.get(videoId)
  if (!pending) {
    const url = `/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`
    pending = fetch(url)
      .then((res) => (res.ok ? res.json() : null))
      .then(channelFromOembed)
      .catch(() => null)
    oembedCache.set(videoId, pending)
    pending.then((value) => value ?? oembedCache.delete(videoId))
  }
  return pending
}

interface Resolved {
  key: string
  patch: Partial<ChannelInfo>
}

const keyOf = (info: ChannelInfo, videoId?: string | null) =>
  `${info.ucId ?? ""}|${info.handle ?? ""}|${videoId ?? ""}`

/**
 * Completes a channel read from the page so it can be saved with its UC id:
 * "@handle" → UC id (channel page canonical link), and when nothing
 * identifies the channel, the video's oEmbed author first.
 */
export function useResolvedChannel(info: ChannelInfo, videoId?: string | null): ChannelInfo & { resolving: boolean } {
  const [resolved, setResolved] = useState<Resolved | null>(null)
  const key = keyOf(info, videoId)
  const needsWork = !info.ucId && (!!info.handle || !!videoId)

  useEffect(() => {
    if (!needsWork) return
    let cancelled = false
    ;(async () => {
      const patch: Partial<ChannelInfo> = {}
      let handle = info.handle
      if (!handle && videoId) {
        const fromVideo = await resolveVideoChannel(videoId)
        if (fromVideo?.ucId) patch.ucId = fromVideo.ucId
        handle = fromVideo?.handle ?? null
        if (handle) patch.handle = handle
        if (fromVideo?.channelName && !info.channelName) patch.channelName = fromVideo.channelName
        if (fromVideo?.channelUrl && !info.channelUrl) patch.channelUrl = fromVideo.channelUrl
      }
      if (!patch.ucId && handle) {
        const ucId = await resolveHandle(handle)
        if (ucId) patch.ucId = ucId
      }
      if (!cancelled) setResolved({ key, patch })
    })()
    return () => {
      cancelled = true
    }
    // `key` covers ucId/handle/videoId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, needsWork])

  return useMemo(() => {
    if (!needsWork) return { ...info, resolving: false }
    if (!resolved || resolved.key !== key) return { ...info, resolving: true }
    const merged = { ...info, ...resolved.patch }
    merged.channelId = merged.ucId ?? merged.handle ?? ""
    return { ...merged, resolving: false }
  }, [info, needsWork, resolved, key])
}
