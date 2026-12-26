import {
  type IconFetchResponse,
  isFetchableIconUrl,
  isIconFetchRequest,
  MAX_ICON_BYTES
} from "@/core/icons/messages"

/**
 * Fetches group icons for content scripts. YouTube's page CSP restricts
 * img-src, so an <img src="https://api.iconify.design/…"> injected into the
 * page is blocked; the background is not subject to the page's CSP.
 */
export async function fetchIconSvg(
  url: string,
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response> = fetch
): Promise<IconFetchResponse> {
  if (!isFetchableIconUrl(url)) return { ok: false }
  try {
    const response = await fetchImpl(url, { credentials: "omit" })
    if (!response.ok) return { ok: false }
    const text = await response.text()
    if (text.length > MAX_ICON_BYTES || !/<svg[\s>]/i.test(text)) return { ok: false }
    return { ok: true, svg: text }
  } catch {
    return { ok: false }
  }
}

const CACHE_KEY = "nestfeed:icon-cache:v1"
const CACHE_LIMIT = 400

type IconCache = Record<string, { svg: string; at: number }>

async function readCache(): Promise<IconCache> {
  try {
    const stored = await chrome.storage.local.get(CACHE_KEY)
    return (stored?.[CACHE_KEY] as IconCache) ?? {}
  } catch {
    return {}
  }
}

/**
 * Icons rarely change, so each URL is fetched once per install and kept in
 * chrome.storage.local (bounded, oldest dropped). Keeps Iconify traffic low
 * and icons instant on every page.
 */
export async function getIconSvgCached(
  url: string,
  fetchImpl?: Parameters<typeof fetchIconSvg>[1]
): Promise<IconFetchResponse> {
  const cache = await readCache()
  const hit = cache[url]
  if (hit) return { ok: true, svg: hit.svg }
  const result = await fetchIconSvg(url, fetchImpl)
  if (result.ok) {
    const next: IconCache = { ...(await readCache()), [url]: { svg: result.svg, at: Date.now() } }
    const urls = Object.keys(next)
    if (urls.length > CACHE_LIMIT) {
      urls
        .sort((a, b) => next[a].at - next[b].at)
        .slice(0, urls.length - CACHE_LIMIT)
        .forEach((old) => delete next[old])
    }
    try {
      await chrome.storage.local.set({ [CACHE_KEY]: next })
    } catch {
      // Storage full/unavailable: serving the icon still works.
    }
  }
  return result
}

export function registerIconHandler() {
  if (typeof chrome === "undefined" || !chrome.runtime?.onMessage) return
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!isIconFetchRequest(message)) return undefined
    getIconSvgCached(message.url).then(sendResponse)
    return true // async response
  })
}
