/**
 * Turns user input into an absolute http(s) URL, adding `https://` when the
 * scheme is missing. Returns null when the result is not a valid web URL.
 */
export function normalizeUrl(input: string): string | null {
  const value = input.trim()
  if (!value) return null
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(value)
    ? value
    : `https://${value}`
  try {
    const url = new URL(withScheme)
    if (url.protocol !== "http:" && url.protocol !== "https:") return null
    if (!url.hostname.includes(".") && url.hostname !== "localhost")
      return null
    return url.toString()
  } catch {
    return null
  }
}

export function isWebUrl(value: string | undefined | null): value is string {
  return !!value && /^https?:\/\//i.test(value)
}

/** "Ada Lovelace" -> "AL", "ada@x.dev" -> "A". */
export function getInitials(name?: string | null, email?: string | null) {
  const source = (name || "").trim()
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean)
    const first = parts[0]?.[0] ?? ""
    const last = parts.length > 1 ? parts[parts.length - 1][0] : ""
    return (first + last).toUpperCase()
  }
  return (email || "?").trim().charAt(0).toUpperCase() || "?"
}

/** Lowercase, accent-insensitive form used for client-side search. */
export function searchable(value: string | undefined | null) {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
}

export function hostnameOf(url: string | undefined | null) {
  if (!url) return ""
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return url
  }
}

export function getErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message
    if (typeof message === "string" && message) return message
  }
  return fallback
}
