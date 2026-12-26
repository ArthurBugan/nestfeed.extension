import { useCallback, useState } from "react"

/** Tracks which groups are expanded in the tree. */
export function useExpandedGroups() {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () => new Set()
  )

  const toggle = useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const setOpen = useCallback((id: string, open: boolean) => {
    setExpanded((prev) => {
      if (prev.has(id) === open) return prev
      const next = new Set(prev)
      if (open) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])

  const collapseAll = useCallback(() => setExpanded(new Set()), [])

  return { expanded, toggle, setOpen, collapseAll }
}
