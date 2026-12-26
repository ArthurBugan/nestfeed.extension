import { QueryClientProvider } from "@tanstack/react-query"
import { createContext, useContext, type ReactNode } from "react"

import { installSnapshotSync } from "@/core/snapshot/query-sync"
import { queryClient } from "@/hooks/utils/queryClient"
import { cn } from "@/lib/utils"

import { useHostDarkMode } from "./hooks/use-host-dark-mode"
import { useOverlayRoot } from "./hooks/use-overlay-root"
import { ToastProvider } from "./toast"

// User + groups come from the background's shared snapshot (rendered from
// chrome.storage at once, kept in sync across scripts and tabs). Idempotent:
// Parcel may hand every content script the same QueryClient module.
installSnapshotSync(queryClient)

interface ContentContextValue {
  dark: boolean
  /** Portal target for popovers/tooltips/dialogs (inside a styled shadow root). */
  overlay: HTMLDivElement | null
}

const ContentContext = createContext<ContentContextValue>({
  dark: false,
  overlay: null
})

export const useContentContext = () => useContext(ContentContext)

/**
 * Shared shell for every content-script UI: React Query, host theme detection
 * (YouTube's `html[dark]`), the overlay portal root and toasts.
 */
export function ContentRoot({
  name,
  cssText,
  className,
  children
}: {
  /** Unique per content script; names the overlay host element. */
  name: string
  cssText: string
  className?: string
  children: ReactNode
}) {
  const dark = useHostDarkMode()
  const overlay = useOverlayRoot(name, cssText, dark)

  return (
    <QueryClientProvider client={queryClient}>
      <ContentContext.Provider value={{ dark, overlay }}>
        <ToastProvider container={overlay}>
          <div className={cn("nf-root", dark && "dark", className)}>
            {children}
          </div>
        </ToastProvider>
      </ContentContext.Provider>
    </QueryClientProvider>
  )
}
