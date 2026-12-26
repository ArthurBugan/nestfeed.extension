import { useState } from "react"

import { cn } from "@/lib/utils"

import { getIconUrl } from "./lib/icons"

/**
 * Renders a group's Iconify icon as an <img>. Custom elements (iconify-icon)
 * are unavailable in content scripts, and the Iconify API's `color` parameter
 * keeps monochrome icons legible in dark mode. Falls back to the default
 * folder icon when the icon name is unknown.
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
  const [failed, setFailed] = useState(false)

  return (
    <img
      src={getIconUrl(failed ? null : icon, color)}
      alt=""
      aria-hidden
      draggable={false}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cn("size-4 shrink-0 select-none", className)}
    />
  )
}
