import { Search, X } from "lucide-react"
import {
  forwardRef,
  type ComponentPropsWithoutRef,
  type KeyboardEvent
} from "react"

import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"

/** Search input with a leading icon and a clear button. */
export const SearchField = forwardRef<
  HTMLInputElement,
  Omit<ComponentPropsWithoutRef<"input">, "onChange" | "value"> & {
    value: string
    onValueChange: (value: string) => void
  }
>(({ value, onValueChange, className, ...props }, ref) => (
  <div className={cn("relative", className)}>
    <Search
      aria-hidden
      className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
    />
    <input
      ref={ref}
      type="text"
      autoComplete="off"
      spellCheck={false}
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
      className="h-9 w-full rounded-md border border-input bg-background pr-8 pl-8 text-sm text-foreground shadow-xs outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30"
      {...props}
    />
    {value && (
      <button
        type="button"
        aria-label={t("commonClearSearch")}
        tabIndex={-1}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onValueChange("")}
        className="absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground">
        <X className="size-3.5" />
      </button>
    )}
  </div>
))
SearchField.displayName = "SearchField"

/** Stops keystrokes from reaching YouTube's global shortcuts (k, j, f, /, …). */
export const stopKeyPropagation = {
  onKeyDown: (event: KeyboardEvent) => event.stopPropagation(),
  onKeyUp: (event: KeyboardEvent) => event.stopPropagation()
}
