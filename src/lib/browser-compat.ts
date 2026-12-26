/**
 * Cross-browser helpers (Chrome MV3, Firefox MV2, Safari MV3).
 *
 * - Firefox exposes `chrome.*` too, but its `chrome` namespace is callback
 *   based in MV2; `browser.*` always returns promises. Safari has both
 *   (promise based). So promise-style calls go through `extensionApi()`,
 *   which prefers `browser`.
 * - Every browser defines `chrome.runtime`, so the browser is detected from
 *   the extension's own URL scheme instead.
 */

export type BrowserType = "chrome" | "firefox" | "safari" | "unknown"

type AnyApi = Record<string, any>
type Globals = typeof globalThis & { browser?: AnyApi; chrome?: AnyApi }

/** The promise-based extension namespace: `browser` when present, else `chrome`. */
export function extensionApi(g: Globals = globalThis as Globals): AnyApi | undefined {
  if (g.browser?.runtime) return g.browser
  if (g.chrome?.runtime) return g.chrome
  return undefined
}

/** Maps an extension base URL (runtime.getURL("")) to the browser that issued it. */
export function browserFromExtensionUrl(url: string | undefined): BrowserType {
  if (!url) return "unknown"
  if (url.startsWith("moz-extension:")) return "firefox"
  if (url.startsWith("safari-web-extension:") || url.startsWith("safari-extension:")) return "safari"
  if (url.startsWith("chrome-extension:") || url.startsWith("extension:")) return "chrome"
  return "unknown"
}

export function getBrowserType(g: Globals = globalThis as Globals): BrowserType {
  try {
    const fromUrl = browserFromExtensionUrl(extensionApi(g)?.runtime?.getURL?.(""))
    if (fromUrl !== "unknown") return fromUrl
  } catch {
    // Fall through to the globals check.
  }
  if ((g as AnyApi).safari !== undefined) return "safari"
  if (g.browser?.runtime) return "firefox"
  if (g.chrome?.runtime) return "chrome"
  return "unknown"
}

/**
 * Wires the toolbar button to the extension's panel:
 * - Chrome: the side panel opens on action click.
 * - Firefox: the sidebar (manifest `sidebar_action`) toggles on click.
 * - Safari: no side panel; the manifest's `action.default_popup` handles it.
 * Every API is feature-detected, so this is a no-op where one is missing.
 */
export function setupToolbarAction(g: Globals = globalThis as Globals) {
  const sidePanel = g.chrome?.["sidePanel"]
  if (typeof sidePanel?.setPanelBehavior === "function") {
    Promise.resolve(sidePanel.setPanelBehavior({ openPanelOnActionClick: true })).catch(
      (error: unknown) => console.error(error)
    )
  }

  const sidebarAction = g.browser?.sidebarAction
  if (!sidebarAction) return
  Promise.resolve(sidebarAction.setPanel?.({ panel: "sidepanel.html" })).catch((error: unknown) =>
    console.error(error)
  )
  const clicks = g.browser?.browserAction?.onClicked
  // sidebarAction.toggle/open must run synchronously inside the click handler
  // (user-gesture requirement), so no awaits before it.
  clicks?.addListener(() => {
    if (typeof sidebarAction.toggle === "function") sidebarAction.toggle()
    else sidebarAction.open?.()
  })
}
