import * as Avatar from "@radix-ui/react-avatar"

import { cn } from "@/lib/utils"

/** Round channel avatar with an initial-letter fallback while/if it fails to load. */
export function ChannelAvatar({
  src,
  name,
  className
}: {
  src?: string | null
  name?: string | null
  className?: string
}) {
  const initial = name?.trim().charAt(0).toUpperCase() || "?"
  return (
    <Avatar.Root
      className={cn(
        "relative inline-flex size-6 shrink-0 overflow-hidden rounded-full bg-muted",
        className
      )}>
      {src && (
        <Avatar.Image
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          className="size-full object-cover"
        />
      )}
      <Avatar.Fallback
        delayMs={src ? 400 : 0}
        className="grid size-full place-items-center text-[0.6em] font-medium text-muted-foreground uppercase"
        aria-hidden>
        {initial}
      </Avatar.Fallback>
    </Avatar.Root>
  )
}
