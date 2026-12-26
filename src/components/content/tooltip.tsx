import * as TooltipPrimitive from "@radix-ui/react-tooltip"
import type { ReactNode } from "react"

import { useContentContext } from "./content-root"

export const TooltipProvider = TooltipPrimitive.Provider

/**
 * Tooltip portaled into the content overlay root (see useOverlayRoot), styled
 * like YouTube's own tooltips since it is used on YouTube chrome.
 */
export function Tooltip({
  label,
  side = "bottom",
  children
}: {
  label: ReactNode
  side?: "top" | "right" | "bottom" | "left"
  children: ReactNode
}) {
  const { overlay } = useContentContext()
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      {overlay && (
        <TooltipPrimitive.Portal container={overlay}>
          <TooltipPrimitive.Content
            side={side}
            sideOffset={6}
            collisionPadding={8}
            className="z-50 rounded-md bg-neutral-700/95 px-2 py-1 text-xs font-medium text-white shadow-md animate-in fade-in-0 zoom-in-95">
            {label}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      )}
    </TooltipPrimitive.Root>
  )
}
