import { Icon } from "@iconify-icon/react"
import { FolderKanban } from "lucide-react"

import { cn } from "@/lib/utils"

import { DEFAULT_GROUP_ICON } from "./lib/group-tree"

/**
 * Group icon tile. Icons are Iconify names (e.g. "lucide:folder" or
 * "twemoji:rocket"); monochrome sets inherit the text colour so they adapt to
 * dark mode. Legacy absolute image URLs are rendered as images.
 */
export function GroupIcon({
  icon,
  size = "md",
  className
}: {
  icon?: string
  size?: "sm" | "md"
  className?: string
}) {
  const box = size === "sm" ? "size-6" : "size-7"
  const glyph = size === "sm" ? 14 : 16
  const name = icon || DEFAULT_GROUP_ICON

  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-md border bg-background text-muted-foreground",
        box,
        className
      )}>
      {name.startsWith("http") ? (
        <img src={name} alt="" width={glyph} height={glyph} />
      ) : name === DEFAULT_GROUP_ICON ? (
        <FolderKanban style={{ width: glyph, height: glyph }} />
      ) : (
        <Icon icon={name} width={glyph} height={glyph} />
      )}
    </span>
  )
}
