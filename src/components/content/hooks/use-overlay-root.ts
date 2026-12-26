import { useEffect, useState } from "react"

import { createShadowStyle } from "../lib/shadow-style"

/**
 * Popovers, tooltips, dialogs and toasts from content scripts are portaled
 * into a dedicated shadow root appended to <body>, instead of next to the
 * inline UI. Inline mounts live deep inside YouTube's layout (the guide drawer
 * is transformed and clips overflow, Shorts reels are transformed too), which
 * would mis-position `position: fixed` layers and hide them behind the
 * masthead. A top-level host gets correct stacking and viewport positioning,
 * and still receives our stylesheet (Radix's default portal target,
 * document.body, would render unstyled outside any shadow root).
 */
interface OverlayEntry {
  host: HTMLElement
  container: HTMLDivElement
  users: number
}

const overlays = new Map<string, OverlayEntry>()

function acquire(id: string, cssText: string): OverlayEntry {
  let entry = overlays.get(id)
  if (!entry || !entry.host.isConnected) {
    entry?.host.remove()
    const host = document.createElement("div")
    host.id = `nestfeed-overlay-${id}`
    host.style.cssText =
      "position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;"
    const shadow = host.attachShadow({ mode: "open" })
    shadow.appendChild(createShadowStyle(cssText))
    const container = document.createElement("div")
    container.className = "nf-root"
    shadow.appendChild(container)
    document.body.appendChild(host)
    entry = { host, container, users: 0 }
    overlays.set(id, entry)
  }
  entry.users += 1
  return entry
}

function release(id: string) {
  const entry = overlays.get(id)
  if (!entry) return
  entry.users -= 1
  if (entry.users <= 0) {
    entry.host.remove()
    overlays.delete(id)
  }
}

export function useOverlayRoot(id: string, cssText: string, dark: boolean) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)

  useEffect(() => {
    const entry = acquire(id, cssText)
    setContainer(entry.container)
    return () => {
      setContainer(null)
      release(id)
    }
  }, [id, cssText])

  useEffect(() => {
    container?.classList.toggle("dark", dark)
  }, [container, dark])

  return container
}
