import { createContext, useContext } from "react"

import type { PanelGroup } from "./lib/group-tree"

export interface ChannelRef {
  id: string
  name: string
  groupId?: string
}

/**
 * Actions that need panel-level UI (dialogs, confirmations). Provided once by
 * GroupsView so deeply nested rows don't need prop drilling.
 */
export interface PanelActions {
  addPage: (groupId?: string) => void
  deleteGroup: (group: PanelGroup) => void
  removeChannel: (channel: ChannelRef) => void
}

const PanelActionsContext = createContext<PanelActions | null>(null)

export const PanelActionsProvider = PanelActionsContext.Provider

export function usePanelActions() {
  const ctx = useContext(PanelActionsContext)
  if (!ctx) throw new Error("usePanelActions must be used inside GroupsView")
  return ctx
}
