/**
 * Lightweight, framework-free DOM for the per-card UI (group badge and hover
 * "+" button). A page can hold hundreds of cards, so each gets a tiny custom
 * element with its own shadow root (isolated from YouTube's CSS) sharing one
 * constructed stylesheet, instead of a React root per card.
 */
import { FALLBACK_ICON_SVG, loadIconElement, sanitizeSvg } from "../lib/icon-svg"
import { getIconUrl, iconColor } from "../lib/icons"
import { badgeDescription, badgeLabel, type BadgeGroup } from "./channel-index"
import { t } from "@/lib/i18n"

export const BADGE_TAG = "nestfeed-card-badge"
export const ADD_TAG = "nestfeed-card-add"

/** Light-DOM rules for the host elements (position, hover reveal). */
const PAGE_CSS = `
${ADD_TAG} {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 1000;
  display: block;
  opacity: 0;
  pointer-events: none;
  transition: opacity 120ms ease;
}
${ADD_TAG}:focus-within,
${ADD_TAG}[data-open] {
  opacity: 1;
  pointer-events: auto;
}
/* The single hover button lives on <body> so YouTube's inline preview
   (which covers the thumbnail on hover) can't hide it. */
${ADD_TAG}[data-floating] {
  position: fixed;
  z-index: 2147483646;
  opacity: 1;
  pointer-events: auto;
}
${ADD_TAG}[data-floating][hidden] { display: none; }
${BADGE_TAG} {
  display: inline-flex;
  flex: none;
  align-items: center;
  vertical-align: middle;
  max-width: 100%;
  margin-left: 6px;
  min-width: 0;
}
${BADGE_TAG}[hidden] { display: none; }
`

/** Shadow-root rules, shared by every badge and button. */
const SHADOW_CSS = `
:host { all: initial; }
button {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  font-family: "Roboto", "Arial", sans-serif;
  -webkit-font-smoothing: antialiased;
}
button:focus-visible {
  outline: 2px solid var(--yt-sys-color-baseline--call-to-action, var(--yt-spec-call-to-action, #065fd4));
  outline-offset: 2px;
}
.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 180px;
  height: 20px;
  padding: 0 7px 0 5px;
  border-radius: 10px;
  font-size: 12px;
  line-height: 20px;
  font-weight: 500;
  color: var(--yt-sys-color-baseline--text-secondary, var(--yt-spec-text-secondary, #606060));
  background: var(--yt-sys-color-baseline--additive-background, var(--yt-spec-badge-chip-background, rgba(0, 0, 0, 0.05)));
  transition: background-color 120ms ease, color 120ms ease;
}
.badge:hover, .badge[data-open] {
  color: var(--yt-sys-color-baseline--text-primary, var(--yt-spec-text-primary, #0f0f0f));
  background: var(--yt-sys-color-baseline--outline, var(--yt-spec-10-percent-layer, rgba(0, 0, 0, 0.1)));
}
.badge .icon { width: 13px; height: 13px; flex: none; display: inline-block; }
.badge .icon > svg { display: block; }
.badge span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.add {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  color: #fff;
  background: rgba(15, 15, 15, 0.72);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  transition: background-color 120ms ease, transform 120ms ease;
}
.add:hover, .add[data-open] { background: rgba(15, 15, 15, 0.9); transform: scale(1.06); }
.add[data-saved] { background: #2563eb; }
.add[data-saved]:hover, .add[data-saved][data-open] { background: #1d4ed8; }
.add svg { width: 18px; height: 18px; }
`

let sharedSheet: CSSStyleSheet | null | undefined

function adoptStyles(root: ShadowRoot) {
  if (sharedSheet === undefined) {
    try {
      sharedSheet = new CSSStyleSheet()
      sharedSheet.replaceSync(SHADOW_CSS)
    } catch {
      sharedSheet = null
    }
  }
  if (sharedSheet) {
    try {
      root.adoptedStyleSheets = [sharedSheet]
      return
    } catch {
      // Firefox content scripts can't adopt sheets across Xray wrappers.
    }
  }
  const style = document.createElement("style")
  style.textContent = SHADOW_CSS
  root.appendChild(style)
}

let pageStyle: HTMLStyleElement | null = null

/** Adds the host rules to the page once; returns a remover. */
export function installPageStyles(doc: Document = document) {
  if (!pageStyle?.isConnected) {
    pageStyle = doc.createElement("style")
    pageStyle.id = "nestfeed-card-actions-style"
    pageStyle.textContent = PAGE_CSS
    ;(doc.head ?? doc.documentElement).appendChild(pageStyle)
  }
  return () => {
    pageStyle?.remove()
    pageStyle = null
  }
}

/** Events that must not reach YouTube (the card link, hover previews, menus). */
const SWALLOWED = ["click", "mousedown", "mouseup", "pointerdown", "pointerup", "touchstart", "touchend", "dblclick", "contextmenu"]

function isolate(host: HTMLElement, onActivate: () => void) {
  for (const type of SWALLOWED) {
    host.addEventListener(type, (event) => {
      event.stopPropagation()
      if (type === "click") {
        event.preventDefault()
        onActivate()
      }
    })
  }
  host.addEventListener("keydown", (event) => {
    // Enter/Space activate the inner button natively (as a click); keep the
    // keys from YouTube's shortcuts and from the parent link.
    if (event.key === "Enter" || event.key === " ") event.stopPropagation()
  })
}

const SVG_NS = "http://www.w3.org/2000/svg"
const ICONS = {
  plus: ["M5 12h14", "M12 5v14"],
  folderCheck: [
    "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
    "m9 13 2 2 4-4"
  ]
}

function svgIcon(paths: string[]) {
  const svg = document.createElementNS(SVG_NS, "svg")
  svg.setAttribute("viewBox", "0 0 24 24")
  svg.setAttribute("fill", "none")
  svg.setAttribute("stroke", "currentColor")
  svg.setAttribute("stroke-width", "2.25")
  svg.setAttribute("stroke-linecap", "round")
  svg.setAttribute("stroke-linejoin", "round")
  svg.setAttribute("aria-hidden", "true")
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, "path")
    path.setAttribute("d", d)
    svg.appendChild(path)
  }
  return svg
}

export interface CardControl {
  host: HTMLElement
  button: HTMLButtonElement
}

function createControl(tag: string, className: string, onActivate: (button: HTMLButtonElement) => void): CardControl {
  const host = document.createElement(tag)
  const root = host.attachShadow({ mode: "open" })
  adoptStyles(root)
  const button = document.createElement("button")
  button.type = "button"
  button.className = className
  root.appendChild(button)
  isolate(host, () => onActivate(button))
  return { host, button }
}

/** Circular "+" shown over the thumbnail on hover/focus. */
export function createAddButton(onActivate: (button: HTMLButtonElement) => void) {
  return createControl(ADD_TAG, "add", onActivate)
}

export function renderAddButton(control: CardControl, groups: BadgeGroup[]) {
  const saved = groups.length > 0
  const label = badgeDescription(groups)
  const signature = `${saved}|${label}`
  if (control.button.dataset.signature === signature) return
  control.button.dataset.signature = signature
  control.button.toggleAttribute("data-saved", saved)
  control.button.title = label
  control.button.setAttribute("aria-label", label)
  control.button.replaceChildren(svgIcon(saved ? ICONS.folderCheck : ICONS.plus))
}

/** Group badge next to the channel name. */
export function createBadge(onActivate: (button: HTMLButtonElement) => void) {
  return createControl(BADGE_TAG, "badge", onActivate)
}

export function renderBadge(control: CardControl, groups: BadgeGroup[], dark: boolean) {
  const label = badgeLabel(groups)
  control.host.hidden = !label
  if (!label) return
  const icon = groups.length === 1 ? groups[0].icon : "lucide:folders"
  const iconUrl = getIconUrl(icon, iconColor(dark))
  const signature = `${label}|${iconUrl}|${badgeDescription(groups)}`
  if (control.button.dataset.signature === signature) return
  control.button.dataset.signature = signature

  // Inline SVG via the background: YouTube's CSP blocks third-party <img> sources.
  const iconBox = document.createElement("span")
  iconBox.className = "icon"
  iconBox.setAttribute("aria-hidden", "true")
  void (async () => {
    const svg =
      (await loadIconElement(iconUrl)) ??
      (await loadIconElement(getIconUrl(null, iconColor(dark)))) ??
      sanitizeSvg(FALLBACK_ICON_SVG)
    if (svg && control.button.dataset.signature === signature) iconBox.replaceChildren(svg)
  })()
  const text = document.createElement("span")
  text.textContent = label
  control.button.replaceChildren(iconBox, text)
  control.button.title = badgeDescription(groups)
  control.button.setAttribute("aria-label", t("cardsBadgeLabel", badgeDescription(groups)))
}

export function setControlOpen(control: CardControl | null | undefined, open: boolean) {
  if (!control) return
  control.host.toggleAttribute("data-open", open)
  control.button.toggleAttribute("data-open", open)
}
