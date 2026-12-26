import { ICON_FETCH_MESSAGE, type IconFetchResponse } from "@/core/icons/messages"

const SVG_NS = "http://www.w3.org/2000/svg"
const BLOCKED_TAGS = new Set(["script", "foreignobject", "iframe", "object", "embed", "style"])

/**
 * Parses SVG markup into a detached, inert <svg> element: scripts, event
 * handlers and external references are removed. Returns null for anything
 * that isn't a well-formed SVG document.
 */
export function sanitizeSvg(markup: string, doc: Document = document): SVGSVGElement | null {
  const parsed = new DOMParser().parseFromString(markup, "image/svg+xml")
  const root = parsed.documentElement
  if (!root || root.localName !== "svg" || parsed.getElementsByTagName("parsererror").length)
    return null

  const walk = (el: Element) => {
    for (const child of [...el.children]) {
      if (BLOCKED_TAGS.has(child.localName.toLowerCase())) child.remove()
      else walk(child)
    }
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase()
      const value = attr.value.trim().toLowerCase()
      if (name.startsWith("on")) el.removeAttribute(attr.name)
      else if ((name === "href" || name === "xlink:href") && !value.startsWith("#"))
        el.removeAttribute(attr.name)
      else if (value.startsWith("javascript:")) el.removeAttribute(attr.name)
    }
  }
  walk(root)

  const svg = doc.importNode(root, true) as unknown as SVGSVGElement
  if (svg.namespaceURI !== SVG_NS) return null
  svg.setAttribute("width", "100%")
  svg.setAttribute("height", "100%")
  svg.setAttribute("aria-hidden", "true")
  svg.setAttribute("focusable", "false")
  return svg
}

type Loader = (url: string) => Promise<string | null>

/** Default loader: the background fetches the SVG (outside the page's CSP). */
const viaBackground: Loader = (url) =>
  new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ type: ICON_FETCH_MESSAGE, url }, (response?: IconFetchResponse) => {
        if (chrome.runtime.lastError || !response?.ok) resolve(null)
        else resolve(response.svg)
      })
    } catch {
      resolve(null)
    }
  })

const cache = new Map<string, Promise<string | null>>()
let loader: Loader = viaBackground

/** Loads (once per URL, per frame) the SVG markup of an icon URL. */
export function loadIconMarkup(url: string): Promise<string | null> {
  let pending = cache.get(url)
  if (!pending) {
    pending = loader(url)
    cache.set(url, pending)
    // Don't remember failures forever (e.g. the worker was restarting).
    pending.then((markup) => {
      if (markup === null) setTimeout(() => cache.delete(url), 30_000)
    })
  }
  return pending
}

/** Bundled lucide "folder" (currentColor): shown when no icon can be fetched (offline, rate-limited). */
export const FALLBACK_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>'

/** Resolves an icon URL to a fresh inert <svg> element, or null. */
export async function loadIconElement(url: string, doc: Document = document) {
  const markup = await loadIconMarkup(url)
  return markup ? sanitizeSvg(markup, doc) : null
}

/** Test hooks. */
export function setIconLoader(next: Loader | null) {
  loader = next ?? viaBackground
  cache.clear()
}
