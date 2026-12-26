import { extensionApi } from "@/lib/browser-compat"

import { pushRecent } from "./items"

/** chrome.storage.local key holding recently used palette item keys. */
export const RECENTS_KEY = "nestfeedPaletteRecents"

export async function loadRecents(): Promise<string[]> {
  try {
    const result = await extensionApi()?.storage?.local?.get(RECENTS_KEY)
    const value = result?.[RECENTS_KEY]
    return Array.isArray(value) ? value.filter((v: unknown): v is string => typeof v === "string") : []
  } catch {
    return []
  }
}

export async function saveRecent(key: string): Promise<string[]> {
  const next = pushRecent(await loadRecents(), key)
  try {
    await extensionApi()?.storage?.local?.set({ [RECENTS_KEY]: next })
  } catch {
    // Recents are a convenience; ignore quota/context errors.
  }
  return next
}
