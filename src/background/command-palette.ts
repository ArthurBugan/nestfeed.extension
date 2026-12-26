/**
 * Background half of the command palette:
 * - forwards the `open-command-palette` browser command (rebindable at
 *   chrome://extensions/shortcuts) to the active tab's content script;
 * - tells content scripts which shortcut is bound, so they only fall back to
 *   an in-page Alt+G listener when the commands API is missing;
 * - tries to open the side panel (Chrome) / sidebar (Firefox) for the
 *   palette's "Open side panel" action. Both APIs require a user gesture and
 *   may refuse a request relayed from a page; the palette then explains how
 *   to open it instead.
 */
import {
  GET_PALETTE_SHORTCUT_MESSAGE,
  OPEN_SIDE_PANEL_MESSAGE,
  PALETTE_COMMAND,
  TOGGLE_PALETTE_MESSAGE
} from "@/components/content/command-palette/keys"
import { extensionApi } from "@/lib/browser-compat"

type AnyApi = Record<string, any>
type Globals = typeof globalThis & { browser?: AnyApi; chrome?: AnyApi }

async function sendToActiveTab(api: AnyApi, tab?: { id?: number }) {
  let target = tab
  if (!target?.id) {
    const [active] = (await api.tabs.query({ active: true, currentWindow: true })) ?? []
    target = active
  }
  if (target?.id === undefined) return
  try {
    await api.tabs.sendMessage(target.id, { type: TOGGLE_PALETTE_MESSAGE })
  } catch {
    // No content script on this tab (not YouTube): nothing to open.
  }
}

/** Opens the side panel synchronously (user-gesture rules), resolving to success. */
function openSidePanel(g: Globals, tabId?: number, windowId?: number): Promise<boolean> {
  try {
    const sidePanel = g.chrome?.["sidePanel"]
    if (typeof sidePanel?.open === "function" && (tabId !== undefined || windowId !== undefined)) {
      return Promise.resolve(sidePanel.open(tabId !== undefined ? { tabId } : { windowId })).then(
        () => true,
        () => false
      )
    }
    const sidebarAction = g.browser?.sidebarAction
    if (typeof sidebarAction?.open === "function") {
      return Promise.resolve(sidebarAction.open()).then(
        () => true,
        () => false
      )
    }
  } catch {
    // Fall through.
  }
  return Promise.resolve(false)
}

export function setupCommandPalette(g: Globals = globalThis as Globals) {
  const api = extensionApi(g)
  if (!api) return

  api.commands?.onCommand?.addListener((command: string, tab?: { id?: number }) => {
    if (command === PALETTE_COMMAND) void sendToActiveTab(api, tab)
  })

  api.runtime?.onMessage?.addListener(
    (message: { type?: string } | null, sender: { tab?: { id?: number; windowId?: number } }, sendResponse: (r: unknown) => void) => {
      if (message?.type === GET_PALETTE_SHORTCUT_MESSAGE) {
        if (typeof api.commands?.getAll !== "function") {
          sendResponse({ shortcut: null })
          return false
        }
        Promise.resolve(api.commands.getAll())
          .then((commands: { name?: string; shortcut?: string }[]) => {
            const command = commands?.find((c) => c.name === PALETTE_COMMAND)
            sendResponse({ shortcut: command ? (command.shortcut ?? "") : null })
          })
          .catch(() => sendResponse({ shortcut: null }))
        return true
      }
      if (message?.type === OPEN_SIDE_PANEL_MESSAGE) {
        openSidePanel(g, sender?.tab?.id, sender?.tab?.windowId).then((ok) => sendResponse({ ok }))
        return true
      }
      return false
    }
  )
}
