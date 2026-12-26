import { CircleAlert, CircleCheck, Info, X } from "lucide-react"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from "react"
import { createPortal } from "react-dom"

import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"

/**
 * Small toast system for content scripts. Sonner and the Radix toaster used by
 * the extension pages inject styles/portals into document.body, outside our
 * shadow roots, so toasts here render into the overlay root instead.
 */
export type ToastVariant = "success" | "error" | "info"

export interface ToastOptions {
  title: string
  description?: string
  variant?: ToastVariant
  action?: { label: string; onClick: () => void }
  /** Milliseconds before auto-dismiss. */
  duration?: number
}

interface ToastItem extends ToastOptions {
  id: number
}

interface ToastApi {
  toast: (options: ToastOptions) => number
  dismiss: (id: number) => void
}

const ToastContext = createContext<ToastApi | null>(null)

export function useToast() {
  const api = useContext(ToastContext)
  if (!api) throw new Error("useToast must be used inside <ContentRoot>")
  return api
}

const MAX_TOASTS = 3

export function ToastProvider({
  container,
  children
}: {
  container: Element | null
  children: ReactNode
}) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const nextId = useRef(1)

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((item) => item.id !== id))
  }, [])

  const toast = useCallback((options: ToastOptions) => {
    const id = nextId.current++
    setToasts((current) => [...current, { ...options, id }].slice(-MAX_TOASTS))
    return id
  }, [])

  const api = useMemo(() => ({ toast, dismiss }), [toast, dismiss])

  return (
    <ToastContext.Provider value={api}>
      {children}
      {container &&
        toasts.length > 0 &&
        createPortal(
          <ol
            aria-label={t("toastNotifications")}
            className="fixed bottom-6 left-1/2 z-50 flex w-[min(360px,calc(100vw-32px))] -translate-x-1/2 flex-col gap-2">
            {toasts.map((item) => (
              <ToastCard key={item.id} item={item} onDismiss={dismiss} />
            ))}
          </ol>,
          container
        )}
    </ToastContext.Provider>
  )
}

const ICONS = {
  success: CircleCheck,
  error: CircleAlert,
  info: Info
} satisfies Record<ToastVariant, unknown>

function ToastCard({
  item,
  onDismiss
}: {
  item: ToastItem
  onDismiss: (id: number) => void
}) {
  const variant = item.variant ?? "info"
  const Icon = ICONS[variant]
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (paused) return
    const timer = window.setTimeout(
      () => onDismiss(item.id),
      item.duration ?? (item.action ? 6000 : 4000)
    )
    return () => window.clearTimeout(timer)
  }, [item.id, item.duration, item.action, paused, onDismiss])

  return (
    <li
      role={variant === "error" ? "alert" : "status"}
      aria-live={variant === "error" ? "assertive" : "polite"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="flex items-start gap-3 rounded-lg border bg-popover px-3.5 py-3 text-popover-foreground shadow-lg animate-in fade-in-0 slide-in-from-bottom-2">
      <Icon
        aria-hidden
        className={cn(
          "mt-0.5 size-4 shrink-0",
          variant === "success" && "text-primary",
          variant === "error" && "text-destructive",
          variant === "info" && "text-muted-foreground"
        )}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium leading-5">{item.title}</p>
        {item.description && (
          <p className="mt-0.5 text-xs text-muted-foreground">
            {item.description}
          </p>
        )}
      </div>
      {item.action && (
        <button
          type="button"
          onClick={() => {
            item.action?.onClick()
            onDismiss(item.id)
          }}
          className="shrink-0 rounded-md px-2 py-0.5 text-sm font-medium text-primary outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50">
          {item.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label={t("toastDismiss")}
        onClick={() => onDismiss(item.id)}
        className="-mr-1 grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
        <X className="size-3.5" />
      </button>
    </li>
  )
}
