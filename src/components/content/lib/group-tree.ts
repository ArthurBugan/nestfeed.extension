import type { Channel, Group } from "@/hooks/useQuery/useGroups"

import { DEFAULT_GROUP_ICON } from "./constants"

export interface GroupNode {
  id: string
  name: string
  icon: string
  channelCount: number
  parentId: string | null
  channels: Channel[]
  children: GroupNode[]
}

export interface FlatGroup extends Omit<GroupNode, "children"> {
  /** Depth in the tree (0 for root groups). */
  depth: number
}

/**
 * Turns the flat API list into a tree. Groups whose parent is missing from the
 * list are promoted to roots so nothing silently disappears. API order is kept
 * at every level (it already reflects the user's display order).
 */
export function buildGroupTree(groups: Group[] | undefined | null): GroupNode[] {
  if (!groups?.length) return []

  const nodes = new Map<string, GroupNode>()
  for (const group of groups) {
    nodes.set(String(group.id), {
      id: String(group.id),
      name: group.name,
      icon: group.icon || DEFAULT_GROUP_ICON,
      channelCount: group.channelCount || group.channels?.length || 0,
      parentId: group.parentId ? String(group.parentId) : null,
      channels: group.channels ?? [],
      children: []
    })
  }

  const roots: GroupNode[] = []
  for (const node of nodes.values()) {
    const parent =
      node.parentId && node.parentId !== node.id
        ? nodes.get(node.parentId)
        : undefined
    if (parent && !isAncestor(node, parent, nodes)) parent.children.push(node)
    else roots.push(node)
  }
  return roots
}

/** Guards against parent cycles in bad data (a → b → a). */
function isAncestor(
  node: GroupNode,
  candidate: GroupNode,
  nodes: Map<string, GroupNode>
) {
  let current: GroupNode | undefined = candidate
  const seen = new Set<string>()
  while (current?.parentId && !seen.has(current.id)) {
    if (current.parentId === node.id) return true
    seen.add(current.id)
    current = nodes.get(current.parentId)
  }
  return false
}

/** Depth-first flattening, used by lists that show the hierarchy by indent. */
export function flattenGroupTree(roots: GroupNode[], depth = 0): FlatGroup[] {
  return roots.flatMap(({ children, ...group }) => [
    { ...group, depth },
    ...flattenGroupTree(children, depth + 1)
  ])
}

/** Case- and accent-insensitive search key. */
export function searchKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
}

export function filterGroups(groups: FlatGroup[], query: string) {
  const key = searchKey(query)
  if (!key) return groups
  return groups.filter((group) => searchKey(group.name).includes(key))
}
