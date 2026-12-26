import { useSyncExternalStore } from "react"

/**
 * YouTube is a single-page app: the URL changes without a reload and the
 * `yt-navigate-finish` event fires once the new page has rendered. This hook
 * re-renders on those navigations and returns the current href.
 */
const NAVIGATION_EVENTS = ["yt-navigate-finish", "popstate"] as const

function subscribe(onChange: () => void) {
  for (const name of NAVIGATION_EVENTS) window.addEventListener(name, onChange)
  document.addEventListener("yt-navigate-finish", onChange)
  return () => {
    for (const name of NAVIGATION_EVENTS)
      window.removeEventListener(name, onChange)
    document.removeEventListener("yt-navigate-finish", onChange)
  }
}

const getHref = () => location.href

export function useYouTubeLocation() {
  return useSyncExternalStore(subscribe, getHref, getHref)
}
