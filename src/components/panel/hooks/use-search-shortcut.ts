import { useEffect, type RefObject } from "react"

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
  )
}

/** Focuses the given input when "/" (or Ctrl/Cmd+K) is pressed. */
export function useSearchShortcut(ref: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isSlash = event.key === "/" && !isTypingTarget(event.target)
      const isCmdK =
        event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)
      if (!isSlash && !isCmdK) return
      event.preventDefault()
      ref.current?.focus()
      ref.current?.select()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [ref])
}
