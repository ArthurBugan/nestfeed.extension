import { Globe } from "lucide-react"
import { useEffect, useState } from "react"

import { cn } from "@/lib/utils"

/**
 * Favicon of a saved link. Tries each candidate in turn (saved thumbnail,
 * then the site's /favicon.ico) and ends on a neutral globe, so a missing,
 * broken or blocked image never leaves a hole. Images load without a referrer.
 */
export function LinkFavicon({ icons, className }: { icons: string[]; className?: string }) {
  const [index, setIndex] = useState(0)
  const key = icons.join("|")
  useEffect(() => setIndex(0), [key])
  const src = icons[index]
  return (
    <span
      aria-hidden
      data-link-favicon={src ? "image" : "fallback"}
      className={cn("relative grid size-6 shrink-0 place-items-center overflow-hidden rounded-md", className)}>
      {src ? (
        <img
          key={src}
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setIndex((i) => i + 1)}
          // A 1x1 tracking pixel or blank image is as bad as no icon.
          // (SVGs without an intrinsic size report 0 and are kept.)
          onLoad={(event) => {
            const width = event.currentTarget.naturalWidth
            if (width > 0 && width < 8) setIndex((i) => i + 1)
          }}
          className="size-full object-contain"
        />
      ) : (
        <Globe className="size-[70%]" strokeWidth={1.75} />
      )}
    </span>
  )
}
