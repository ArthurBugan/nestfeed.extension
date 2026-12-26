import { useEffect, useState } from "react"

export type ColorScheme = "light" | "dark"

const QUERY = "(prefers-color-scheme: dark)"

function currentScheme(): ColorScheme {
  if (typeof window === "undefined" || !window.matchMedia) return "light"
  return window.matchMedia(QUERY).matches ? "dark" : "light"
}

/**
 * Follows the OS / browser colour scheme and mirrors it as the `.dark` class on
 * <html>, so Radix portals (dialogs, menus) are themed too.
 */
export function useColorScheme(): ColorScheme {
  const [scheme, setScheme] = useState<ColorScheme>(currentScheme)

  useEffect(() => {
    const media = window.matchMedia?.(QUERY)
    if (!media) return
    const update = () => setScheme(media.matches ? "dark" : "light")
    update()
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle("dark", scheme === "dark")
    root.style.colorScheme = scheme
  }, [scheme])

  return scheme
}
