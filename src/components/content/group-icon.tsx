import { useEffect, useRef } from "react"

import { cn } from "@/lib/utils"

import { FALLBACK_ICON_SVG, loadIconElement, sanitizeSvg } from "./lib/icon-svg"
import { getIconUrl } from "./lib/icons"

/**
 * Renders a group's Iconify icon as inline SVG. YouTube's CSP blocks
 * third-party <img> sources, so the SVG is fetched by the background and
 * inserted (sanitized) into the shadow DOM. Iconify's `color` parameter keeps
 * monochrome icons legible in dark mode. Falls back to the default folder icon.
 */
export function GroupIcon({
  icon,
  color,
  className
}: {
  icon?: string | null
  color?: string
  className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    let cancelled = false
    const host = ref.current
    if (!host) return
    ;(async () => {
      const svg =
        (await loadIconElement(getIconUrl(icon, color), host.ownerDocument)) ??
        (await loadIconElement(getIconUrl(null, color), host.ownerDocument)) ??
        sanitizeSvg(FALLBACK_ICON_SVG, host.ownerDocument)
      if (!cancelled) host.replaceChildren(...(svg ? [svg] : []))
    })()
    return () => {
      cancelled = true
    }
  }, [icon, color])

  return (
    <span
      ref={ref}
      aria-hidden
      style={color ? { color } : undefined}
      className={cn("inline-block size-4 shrink-0 select-none [&>svg]:block", className)}
    />
  )
}
