/**
 * Looks up an extension locale message, falling back to English copy when the
 * key does not exist (or chrome.i18n is unavailable, e.g. in tests).
 */
export function t(key: string, fallback: string, substitutions?: string[]) {
  try {
    const message = chrome?.i18n?.getMessage(key, substitutions)
    if (message) return message
  } catch {
    // Extension context invalidated (extension reloaded under a live page).
  }
  if (!substitutions?.length) return fallback
  return substitutions.reduce(
    (text, value, index) => text.replaceAll(`$${index + 1}`, value),
    fallback
  )
}
