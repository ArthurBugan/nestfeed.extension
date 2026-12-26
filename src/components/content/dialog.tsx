import {
  useEffect,
  useId,
  useRef,
  type KeyboardEvent,
  type ReactNode
} from "react"
import { createPortal } from "react-dom"

import { cn } from "@/lib/utils"

import { useContentContext } from "./content-root"

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Modal dialog for content scripts, portaled into the overlay root.
 *
 * Radix Dialog's focus trap listens for `focusin` on `document`, where events
 * from inside a shadow root are retargeted to the host element; it treats
 * every Tab inside the dialog as "focus escaped" and yanks focus back. This
 * small dialog traps Tab itself (reading focus from the shadow root), closes
 * on Esc / backdrop click and restores focus on close.
 */
export function ContentDialog({
  open,
  onOpenChange,
  title,
  description,
  className,
  children
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  className?: string
  children: ReactNode
}) {
  const { overlay } = useContentContext()
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  const visible = open && !!overlay

  useEffect(() => {
    if (!visible) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    const { overflow } = document.documentElement.style
    document.documentElement.style.overflow = "hidden"

    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current
      const target =
        panel?.querySelector<HTMLElement>("[data-autofocus]") ??
        panel?.querySelector<HTMLElement>(FOCUSABLE) ??
        panel
      target?.focus({ preventScroll: true })
    })

    return () => {
      cancelAnimationFrame(frame)
      document.documentElement.style.overflow = overflow
      previouslyFocused?.focus?.({ preventScroll: true })
    }
  }, [visible])

  if (!visible) return null

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation()
    if (event.key === "Escape") {
      event.preventDefault()
      onOpenChange(false)
      return
    }
    if (event.key !== "Tab" || !panelRef.current) return
    const focusables = Array.from(
      panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)
    ).filter((el) => el.offsetParent !== null || el === document.activeElement)
    if (focusables.length === 0) return
    const root = panelRef.current.getRootNode() as ShadowRoot | Document
    const current = root.activeElement
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    if (event.shiftKey && (current === first || !panelRef.current.contains(current))) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && current === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 grid place-items-center p-4"
      onKeyDown={onKeyDown}
      onKeyUp={(event) => event.stopPropagation()}>
      <div
        aria-hidden
        className="absolute inset-0 bg-black/50 backdrop-blur-[2px] animate-in fade-in-0"
        onClick={() => onOpenChange(false)}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          "relative w-full max-w-[400px] overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-2xl outline-none animate-in fade-in-0 zoom-in-95",
          className
        )}>
        <div className="space-y-1 px-5 pt-5 pb-4">
          <h2 id={titleId} className="text-base font-semibold">
            {title}
          </h2>
          {description && (
            <p id={descriptionId} className="text-sm text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {children}
      </div>
    </div>,
    overlay
  )
}
