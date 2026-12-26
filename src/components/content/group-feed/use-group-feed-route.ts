import { useCallback, useEffect, useState } from "react"

import { onOpenGroupFeed } from "../lib/events"
import { parseGroupFeedHash, withGroupFeedHash } from "./feed-utils"

function setHash(groupId: string | null) {
  const next = withGroupFeedHash(location.href, groupId)
  if (next !== location.href) history.replaceState(history.state, "", next)
}

/**
 * Which group's feed is open. Opened by the `nestfeed:open-group-feed` event
 * or a `#nestfeed-group=<id>` deep link (kept in the URL so a reload reopens
 * it); closed by `close()` or any YouTube navigation. replaceState keeps
 * YouTube's own history entries (and its history.state) untouched.
 */
export function useGroupFeedRoute() {
  const [groupId, setGroupId] = useState<string | null>(() =>
    parseGroupFeedHash(location.hash)
  )

  const open = useCallback((id: string) => {
    setGroupId(id)
    setHash(id)
  }, [])

  const close = useCallback(() => {
    setGroupId(null)
    setHash(null)
  }, [])

  useEffect(() => onOpenGroupFeed(open), [open])

  useEffect(() => {
    const onHashChange = () => setGroupId(parseGroupFeedHash(location.hash))
    // The URL is about to change anyway; just drop the view.
    const onNavigate = () => setGroupId(null)
    window.addEventListener("hashchange", onHashChange)
    document.addEventListener("yt-navigate-start", onNavigate)
    window.addEventListener("popstate", onHashChange)
    return () => {
      window.removeEventListener("hashchange", onHashChange)
      document.removeEventListener("yt-navigate-start", onNavigate)
      window.removeEventListener("popstate", onHashChange)
    }
  }, [])

  return { groupId, open, close }
}
