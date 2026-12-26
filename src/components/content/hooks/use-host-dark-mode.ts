import { useSyncExternalStore } from "react"

/**
 * Whether the host page is in dark mode. YouTube flags it with `html[dark]`
 * (independent of the OS setting); other sites (nestfeed.app) use a `.dark`
 * class. Pages with neither fall back to the OS preference.
 */
function readDark() {
  const html = document.documentElement
  if (html.hasAttribute("dark")) return true
  if (html.classList.contains("dark")) return true
  if (location.hostname.endsWith("youtube.com")) return false
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false
}

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["dark", "class"]
  })
  const media = window.matchMedia?.("(prefers-color-scheme: dark)")
  media?.addEventListener("change", onChange)
  return () => {
    observer.disconnect()
    media?.removeEventListener("change", onChange)
  }
}

export function useHostDarkMode() {
  return useSyncExternalStore(subscribe, readDark, () => false)
}
