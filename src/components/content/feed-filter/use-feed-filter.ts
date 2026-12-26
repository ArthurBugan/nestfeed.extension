import { useEffect, useRef, useState } from "react"

import { createLimiter } from "../group-feed/feed-utils"
import { resolveHandle } from "../lib/youtube"
import { applyFeedFilter, ensureHiddenStyle, readAllCardChannels, restoreAll } from "./dom"
import {
  extractHandleMap,
  matchesGroup,
  needsHandleResolution,
  type GroupMatcher
} from "./match"

/* -------------------------------------------------------------------------- */
/* handle → UC map shared by every mounted filter bar                         */
/* -------------------------------------------------------------------------- */

const HANDLE_MAP_KEY = "nestfeed:handle-map"
const handleMap = new Map<string, string>()
const failedHandles = new Set<string>()
let scannedScripts = 0

try {
  const stored = JSON.parse(localStorage.getItem(HANDLE_MAP_KEY) ?? "{}")
  for (const [handle, ucId] of Object.entries(stored)) {
    if (typeof ucId === "string") handleMap.set(handle, ucId)
  }
} catch {
  // Corrupt or unavailable storage: start empty.
}

let persistTimer = 0
function persistHandleMap() {
  window.clearTimeout(persistTimer)
  persistTimer = window.setTimeout(() => {
    try {
      // Keep the most recent entries only.
      const entries = Array.from(handleMap.entries()).slice(-2000)
      localStorage.setItem(HANDLE_MAP_KEY, JSON.stringify(Object.fromEntries(entries)))
    } catch {
      // Quota or privacy mode: the in-memory map still works.
    }
  }, 1000)
}

/** Reads handle/UC pairs from the page's server-rendered data (initial load). */
function scanPageData() {
  const scripts = document.querySelectorAll("script:not([src])")
  if (scripts.length === scannedScripts) return
  scannedScripts = scripts.length
  const before = handleMap.size
  for (const script of Array.from(scripts)) {
    const text = script.textContent ?? ""
    if (text.includes("canonicalBaseUrl")) extractHandleMap(text, handleMap)
  }
  if (handleMap.size !== before) persistHandleMap()
}

/** Fetching a channel page is heavy; keep few in flight and cap per page. */
const resolveLimit = createLimiter(2)
const MAX_RESOLVES_PER_RUN = 24

/* -------------------------------------------------------------------------- */
/* Hook                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Applies a group filter to the video cards inside `scope` while `matcher` is
 * set, and keeps applying it as YouTube appends cards (infinite scroll,
 * continuation) through a debounced MutationObserver. Clearing the matcher,
 * deactivating or unmounting restores every card.
 */
export function useFeedFilter(scope: Element | null, matcher: GroupMatcher | null, active: boolean) {
  const [hidden, setHidden] = useState(0)
  const [resolvedVersion, setResolvedVersion] = useState(0)
  const inFlight = useRef(new Set<string>())

  useEffect(() => {
    if (!scope || !matcher || !active) {
      setHidden(0)
      return
    }
    ensureHiddenStyle()
    let timer = 0
    let disposed = false

    const resolvePending = () => {
      const pending = new Set<string>()
      for (const card of readAllCardChannels(scope)) {
        if (!card.handle || failedHandles.has(card.handle) || inFlight.current.has(card.handle)) continue
        if (needsHandleResolution(card, matcher, handleMap)) pending.add(card.handle)
      }
      for (const handle of Array.from(pending).slice(0, MAX_RESOLVES_PER_RUN)) {
        inFlight.current.add(handle)
        void resolveLimit(() => resolveHandle(handle)).then((ucId) => {
          inFlight.current.delete(handle)
          if (ucId) {
            handleMap.set(handle, ucId)
            persistHandleMap()
            if (!disposed && matcher.ucIds.has(ucId)) setResolvedVersion((v) => v + 1)
          } else {
            failedHandles.add(handle)
          }
        })
      }
    }

    const run = () => {
      timer = 0
      scanPageData()
      const result = applyFeedFilter(scope, (card) => matchesGroup(card, matcher, handleMap))
      setHidden(result.hidden)
      resolvePending()
    }
    run()

    const schedule = () => {
      if (!timer) timer = window.setTimeout(run, 200)
    }
    const observer = new MutationObserver((records) => {
      // Ignore our own attribute flips; only react to added/removed nodes.
      if (records.some((record) => record.addedNodes.length || record.removedNodes.length)) schedule()
    })
    observer.observe(scope, { childList: true, subtree: true })

    return () => {
      disposed = true
      window.clearTimeout(timer)
      observer.disconnect()
      restoreAll(scope)
    }
  }, [scope, matcher, active, resolvedVersion])

  return hidden
}
