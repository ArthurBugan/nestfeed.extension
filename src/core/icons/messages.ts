/** Content scripts ask the background for an icon's SVG markup. */
export const ICON_FETCH_MESSAGE = "nestfeed:icon:fetch"

export interface IconFetchRequest {
  type: typeof ICON_FETCH_MESSAGE
  url: string
}

export type IconFetchResponse = { ok: true; svg: string } | { ok: false }

export function isIconFetchRequest(message: unknown): message is IconFetchRequest {
  return (
    !!message &&
    typeof message === "object" &&
    (message as { type?: unknown }).type === ICON_FETCH_MESSAGE &&
    typeof (message as { url?: unknown }).url === "string"
  )
}

/** Only https URLs are fetched, and responses are capped (icons are tiny). */
export const MAX_ICON_BYTES = 64 * 1024

export function isFetchableIconUrl(url: string) {
  try {
    return new URL(url).protocol === "https:"
  } catch {
    return false
  }
}
