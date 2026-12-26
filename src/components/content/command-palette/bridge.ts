/** Content-script side of the palette's messaging with the background. */
import { extensionApi } from "@/lib/browser-compat"

import { GET_PALETTE_SHORTCUT_MESSAGE, OPEN_SIDE_PANEL_MESSAGE, TOGGLE_PALETTE_MESSAGE } from "./keys"

/**
 * The shortcut bound to the palette command: a string ("" when the user
 * cleared it), or null when the background/commands API is unavailable (then
 * the in-page Alt+G fallback is used).
 */
export async function fetchPaletteShortcut(): Promise<string | null> {
  try {
    const response = await extensionApi()?.runtime?.sendMessage({ type: GET_PALETTE_SHORTCUT_MESSAGE })
    return typeof response?.shortcut === "string" ? response.shortcut : null
  } catch {
    return null
  }
}

export async function requestSidePanel(): Promise<boolean> {
  try {
    const response = await extensionApi()?.runtime?.sendMessage({ type: OPEN_SIDE_PANEL_MESSAGE })
    return response?.ok === true
  } catch {
    return false
  }
}

/** Listens for the browser command forwarded by the background. */
export function onTogglePaletteMessage(listener: () => void) {
  const runtime = extensionApi()?.runtime
  if (!runtime?.onMessage) return () => {}
  const handler = (message: unknown) => {
    if ((message as { type?: string } | null)?.type === TOGGLE_PALETTE_MESSAGE) listener()
    return undefined
  }
  runtime.onMessage.addListener(handler)
  return () => runtime.onMessage.removeListener(handler)
}
