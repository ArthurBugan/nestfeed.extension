import { useEffect, useMemo, useState } from "react"

import {
  EMPTY_CHANNEL,
  getChannelInfo,
  resolveHandle,
  type ChannelInfo
} from "../lib/youtube"

const sameInfo = (a: ChannelInfo, b: ChannelInfo) =>
  a.channelId === b.channelId &&
  a.ucId === b.ucId &&
  a.handle === b.handle &&
  a.channelName === b.channelName &&
  a.thumbnail === b.thumbnail &&
  a.channelUrl === b.channelUrl

/**
 * The channel shown in `scope` (watch-page owner row or a Shorts channel bar),
 * kept fresh across SPA navigations: YouTube reuses these elements and swaps
 * their links/avatars in place, so the scope is observed for changes. When the
 * page only exposes an @handle, it is resolved to the canonical UC id.
 */
export function useChannelInfo(scope: Element | null | undefined, href: string) {
  const [info, setInfo] = useState<ChannelInfo>(() =>
    scope ? getChannelInfo(scope) : EMPTY_CHANNEL
  )
  const [resolved, setResolved] = useState<{ handle: string; ucId: string } | null>(
    null
  )

  useEffect(() => {
    if (!scope) {
      setInfo(EMPTY_CHANNEL)
      return
    }
    let frame = 0
    const read = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const next = getChannelInfo(scope)
        setInfo((prev) => (sameInfo(prev, next) ? prev : next))
      })
    }
    read()
    const observer = new MutationObserver(read)
    observer.observe(scope, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["href", "src"]
    })
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [scope, href])

  useEffect(() => {
    const handle = info.handle
    if (info.ucId || !handle) return
    let cancelled = false
    resolveHandle(handle).then((ucId) => {
      if (!cancelled && ucId) setResolved({ handle, ucId })
    })
    return () => {
      cancelled = true
    }
  }, [info.handle, info.ucId])

  return useMemo(() => {
    if (info.ucId || !resolved || resolved.handle !== info.handle) return info
    return { ...info, ucId: resolved.ucId, channelId: resolved.ucId }
  }, [info, resolved])
}
