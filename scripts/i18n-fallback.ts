/**
 * Writes src/lib/i18n-fallback.json: the English messages without
 * descriptions, placeholders resolved to `$1`, `$2`…, which `t()` falls back
 * to when chrome.i18n is unavailable (tests, orphaned content scripts). Kept
 * separate from assets/locales/en/messages.json so every content script
 * bundles ~14 KB of strings instead of the full ~43 KB file.
 *
 *   bun scripts/i18n-fallback.ts
 *
 * Run it after editing assets/locales/en/messages.json (a test fails when the
 * two are out of sync).
 */
import { join } from "node:path"

export interface LocaleMessage {
  message: string
  description?: string
  placeholders?: Record<string, { content: string; example?: string }>
}

export const LOCALES_DIR = join(import.meta.dir, "../assets/locales")
export const FALLBACK_FILE = join(import.meta.dir, "../src/lib/i18n-fallback.json")

/** `$NAME$` -> its placeholder content (`$1`…), as chrome.i18n resolves it. */
export function resolvePlaceholders({ message, placeholders = {} }: LocaleMessage) {
  return message.replace(/\$([A-Za-z0-9_@]+)\$/g, (match, name: string) => {
    const placeholder = placeholders[name.toLowerCase()]
    return placeholder ? placeholder.content : match
  })
}

export function buildFallback(messages: Record<string, LocaleMessage>) {
  return Object.fromEntries(
    Object.entries(messages).map(([key, entry]) => [key, resolvePlaceholders(entry)])
  )
}

export const serializeFallback = (fallback: Record<string, string>) =>
  JSON.stringify(fallback, null, 2) + "\n"

if (import.meta.main) {
  const en = await Bun.file(join(LOCALES_DIR, "en/messages.json")).json()
  await Bun.write(FALLBACK_FILE, serializeFallback(buildFallback(en)))
  console.log(`Wrote ${FALLBACK_FILE} (${Object.keys(en).length} messages)`)
}
