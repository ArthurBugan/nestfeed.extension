import { createContext, useCallback, useContext, useMemo, useState } from "react"

const STORAGE_KEY = "nestfeed:sidebar-expanded"

function read(): Set<string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]")
    return new Set(Array.isArray(parsed) ? parsed.map(String) : [])
  } catch {
    return new Set()
  }
}

function write(ids: Set<string>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]))
  } catch {
    // Storage can be unavailable (privacy modes); the state still works.
  }
}

export interface ExpandedGroups {
  isOpen: (id: string) => boolean
  setOpen: (id: string, open: boolean) => void
  /** Replaces the whole set (expand all / collapse all). */
  setAll: (ids: Iterable<string>) => void
  size: number
}

/**
 * Which groups are expanded. Kept in localStorage so the guide looks the same
 * after YouTube re-renders it (navigation, theme or sign-in changes remount us).
 */
export function useExpandedGroupsState(): ExpandedGroups {
  const [ids, setIds] = useState(read)

  const setOpen = useCallback((id: string, open: boolean) => {
    setIds((prev) => {
      if (prev.has(id) === open) return prev
      const next = new Set(prev)
      if (open) next.add(id)
      else next.delete(id)
      write(next)
      return next
    })
  }, [])

  const setAll = useCallback((all: Iterable<string>) => {
    const next = new Set(all)
    write(next)
    setIds(next)
  }, [])

  return useMemo(
    () => ({ isOpen: (id) => ids.has(id), setOpen, setAll, size: ids.size }),
    [ids, setOpen, setAll]
  )
}

export const ExpandedGroupsContext = createContext<ExpandedGroups>({
  isOpen: () => false,
  setOpen: () => {},
  setAll: () => {},
  size: 0
})

export const useExpandedGroups = () => useContext(ExpandedGroupsContext)
