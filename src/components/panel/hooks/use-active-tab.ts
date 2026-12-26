import { useCallback, useEffect, useState } from "react"

import { isWebUrl } from "../lib/format"

export interface ActiveTab {
  url: string
  title: string
}

/**
 * Reads the URL/title of the focused browser tab. Only http(s) pages are
 * returned; the URL is only visible for hosts the extension has access to,
 * so this resolves to null elsewhere.
 */
export async function getActiveTab(): Promise<ActiveTab | null> {
  try {
    if (typeof chrome === "undefined" || !chrome.tabs?.query) return null
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (!tab || !isWebUrl(tab.url)) return null
    return { url: tab.url, title: tab.title || "" }
  } catch {
    return null
  }
}

/** Active tab info, refreshed whenever `enabled` flips to true. */
export function useActiveTab(enabled: boolean) {
  const [tab, setTab] = useState<ActiveTab | null>(null)

  const refresh = useCallback(async () => {
    setTab(await getActiveTab())
  }, [])

  useEffect(() => {
    if (enabled) void refresh()
  }, [enabled, refresh])

  return tab
}
