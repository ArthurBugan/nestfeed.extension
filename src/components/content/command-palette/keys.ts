/**
 * Keyboard plumbing for the command palette, kept free of React so the
 * guards can be unit tested.
 *
 * Shortcut: Alt+G (Option+G on macOS), declared as the `open-command-palette`
 * command in the manifest so users can rebind it (chrome://extensions/shortcuts,
 * Firefox: about:addons → Manage Extension Shortcuts). YouTube binds bare keys
 * (k j l f m c t i / , . < > 0-9, Shift+N/P…) and "/" for search, never Alt+G;
 * neither Chrome nor Firefox binds Alt+G (Cmd/Ctrl+K focuses the browser's
 * search bar in Firefox and Chrome on Windows/Linux, and Ctrl/Cmd+Shift+K is
 * Firefox's web console).
 *
 * When the browser delivers the command, the background forwards it to the
 * tab. The in-page Alt+G listener is only a fallback for browsers without
 * `commands` (or when the background can't be reached), so a user who rebinds
 * the shortcut doesn't also keep Alt+G.
 *
 * "g g" (two presses of G within 800 ms) also opens it, but never while the
 * user types in a field (YouTube search, comments, live chat).
 */

export const PALETTE_COMMAND = "open-command-palette"

/** background → tab */
export const TOGGLE_PALETTE_MESSAGE = "nestfeed:toggle-command-palette"
/** tab → background: `{ shortcut: string }` (empty when unbound) */
export const GET_PALETTE_SHORTCUT_MESSAGE = "nestfeed:get-palette-shortcut"
/** tab → background: `{ ok: boolean }` */
export const OPEN_SIDE_PANEL_MESSAGE = "nestfeed:open-side-panel"

/** Other content scripts can open the palette with this DOM event. */
export const OPEN_PALETTE_EVENT = "nestfeed:open-command-palette"

export const DEFAULT_SHORTCUT = "Alt+G"
export const SEQUENCE_TIMEOUT_MS = 800

export interface KeyLike {
  key: string
  code?: string
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  repeat?: boolean
  isComposing?: boolean
}

const TEXT_INPUT_TYPES = new Set([
  "",
  "text",
  "search",
  "email",
  "url",
  "tel",
  "password",
  "number",
  "date",
  "datetime-local",
  "month",
  "time",
  "week"
])

/** True for elements where a key press types text. */
export function isEditableElement(node: unknown): boolean {
  if (!node || typeof node !== "object") return false
  const el = node as HTMLElement
  if (typeof el.tagName !== "string") return false
  const tag = el.tagName.toLowerCase()
  if (tag === "textarea" || tag === "select") return true
  if (tag === "input") {
    const type = (el.getAttribute?.("type") ?? "").toLowerCase()
    return TEXT_INPUT_TYPES.has(type)
  }
  if (el.isContentEditable) return true
  const editable = el.getAttribute?.("contenteditable")
  if (editable !== null && editable !== undefined && editable !== "false") return true
  const role = el.getAttribute?.("role")
  return role === "textbox" || role === "combobox" || role === "searchbox"
}

/**
 * True when the key event comes from a text field anywhere in its composed
 * path (shadow DOM included: YouTube's search box and comment box, our own
 * inputs). Falls back to the deepest active element.
 */
export function isTypingTarget(event: Pick<Event, "composedPath"> | { composedPath?: () => EventTarget[] }, doc: Document = document) {
  const path = event.composedPath?.() ?? []
  if (path.some(isEditableElement)) return true
  let active: Element | null = doc.activeElement
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
  return isEditableElement(active)
}

/** Alt+G / Option+G (by physical key: Option+G types "©" on macOS). */
export function isPaletteShortcut(event: KeyLike) {
  return (
    event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    (event.code === "KeyG" || event.key.toLowerCase() === "g")
  )
}

/**
 * "g" then "g". Returns a function to feed keydown events; it returns true on
 * the second press. Modified keys, auto-repeat, IME composition and keys typed
 * into fields reset the sequence.
 */
export function createSequenceDetector(timeout = SEQUENCE_TIMEOUT_MS) {
  let last = -Infinity
  return (event: KeyLike, typing: boolean, now: number = Date.now()) => {
    const plainG =
      !typing &&
      !event.repeat &&
      !event.isComposing &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      event.key.toLowerCase() === "g"
    if (!plainG) {
      last = -Infinity
      return false
    }
    if (now - last <= timeout) {
      last = -Infinity
      return true
    }
    last = now
    return false
  }
}

const isMac = () => typeof navigator !== "undefined" && /mac|iphone|ipad/i.test(navigator.userAgent)

/**
 * "Alt+Shift+G" (chrome.commands format) → "⌥⇧G" on macOS, "Alt+Shift+G"
 * elsewhere. Firefox reports Mac shortcuts with "Command"/"MacCtrl".
 */
export function formatShortcut(shortcut: string, mac = isMac()): string {
  if (!shortcut) return ""
  if (/[⌘⌥⇧⌃]/.test(shortcut)) return shortcut
  const parts = shortcut.split("+").map((part) => part.trim())
  if (!mac) return parts.map((p) => (p === "Command" ? "Ctrl" : p === "MacCtrl" ? "Ctrl" : p)).join("+")
  const symbols: Record<string, string> = {
    Alt: "⌥",
    Option: "⌥",
    Shift: "⇧",
    Ctrl: "⌘",
    Command: "⌘",
    MacCtrl: "⌃"
  }
  return parts.map((p) => symbols[p] ?? p.toUpperCase()).join("")
}

/** Keys that move the palette selection. */
export type NavAction = "next" | "prev" | "first" | "last" | "nextSection" | "prevSection" | "activate" | "activateAlt" | "close" | null

export function navAction(event: KeyLike): NavAction {
  if (event.isComposing) return null
  switch (event.key) {
    case "ArrowDown":
      return "next"
    case "ArrowUp":
      return "prev"
    case "PageDown":
      return "last"
    case "PageUp":
      return "first"
    case "Tab":
      return event.shiftKey ? "prevSection" : "nextSection"
    case "Enter":
      return event.shiftKey || event.metaKey || event.ctrlKey ? "activateAlt" : "activate"
    case "Escape":
      return "close"
  }
  return null
}
