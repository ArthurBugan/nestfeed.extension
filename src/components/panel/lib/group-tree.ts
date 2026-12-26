import type { Group } from "@/hooks/useQuery/useGroups"

import { searchable } from "./format"

export const DEFAULT_GROUP_ICON = "lucide:folder-kanban"

/** A group as the side panel needs it, with defaults applied. */
export interface PanelGroup {
  id: string
  name: string
  icon: string
  category?: string
  channelCount: number
  parentId: string | null
}

export interface GroupNode extends PanelGroup {
  depth: number
  children: GroupNode[]
}

export function normalizeGroups(groups: Group[] | undefined): PanelGroup[] {
  if (!groups) return []
  return groups.map((group) => ({
    id: group.id,
    name: group.name,
    icon: group.icon || DEFAULT_GROUP_ICON,
    category: group.category,
    channelCount: group.channelCount || 0,
    parentId: group.parentId || null
  }))
}

/**
 * Builds the nested tree, keeping the API order. Groups whose parent is not in
 * the list are treated as roots, and cycles are broken so every group appears
 * exactly once.
 */
export function buildGroupTree(groups: PanelGroup[]): GroupNode[] {
  const ids = new Set(groups.map((g) => g.id))
  const childrenOf = new Map<string, PanelGroup[]>()
  for (const group of groups) {
    if (group.parentId && ids.has(group.parentId)) {
      const list = childrenOf.get(group.parentId) ?? []
      list.push(group)
      childrenOf.set(group.parentId, list)
    }
  }

  const placed = new Set<string>()
  const toNode = (group: PanelGroup, depth: number): GroupNode => {
    placed.add(group.id)
    const children = (childrenOf.get(group.id) ?? [])
      .filter((child) => !placed.has(child.id))
      .map((child) => toNode(child, depth + 1))
    return { ...group, depth, children }
  }

  const roots = groups
    .filter((g) => !g.parentId || !ids.has(g.parentId))
    .map((g) => toNode(g, 0))

  // Anything left over is part of a parent cycle: surface it as a root.
  for (const group of groups) {
    if (!placed.has(group.id)) roots.push(toNode(group, 0))
  }
  return roots
}

/** Groups whose name or category matches the query, in API order. */
export function filterGroups(groups: PanelGroup[], query: string) {
  const q = searchable(query)
  if (!q) return groups
  return groups.filter(
    (g) => searchable(g.name).includes(q) || searchable(g.category).includes(q)
  )
}

/** "Parent / Child" path of the group's ancestors (excluding itself). */
export function getParentPath(group: PanelGroup, groups: PanelGroup[]) {
  const byId = new Map(groups.map((g) => [g.id, g]))
  const names: string[] = []
  const seen = new Set<string>([group.id])
  let parentId = group.parentId
  while (parentId && byId.has(parentId) && !seen.has(parentId)) {
    seen.add(parentId)
    const parent = byId.get(parentId)!
    names.unshift(parent.name)
    parentId = parent.parentId
  }
  return names.join(" / ")
}
