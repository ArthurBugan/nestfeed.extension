/**
 * Pure drag & drop / "Move to…" logic for the group tree, shared by the
 * YouTube guide section and the side panel. No React, no network.
 *
 * The groups API returns groups sorted by `displayOrder`, and both trees keep
 * that list order among siblings, so only the relative order of siblings
 * matters. A move is therefore described by the moved group's new parent and
 * the full, final order of that parent's children.
 */

/** Data type set on drags of our own tree rows (guide section, side panel). */
export const TREE_DRAG_MIME = "application/x-nestfeed-tree"

export interface MovableGroup {
  id: string
  parentId?: string | null
  displayOrder?: number
}

/** Where a dragged group lands relative to the row under the pointer. */
export type DropPosition = "before" | "after" | "inside"

export interface GroupMove {
  groupId: string
  /** Row the group was dropped on; `null` with "inside" means the top level. */
  targetId: string | null
  position: DropPosition
}

export interface GroupMovePlan {
  groupId: string
  fromParentId: string | null
  toParentId: string | null
  /** Final order of `toParentId`'s children (the moved group included). */
  siblingIds: string[]
}

export interface DisplayOrderEntry {
  groupId: string
  displayOrder: number
}

export type MoveRejection = "self" | "cycle" | "depth" | "missing" | "noop"

/** The API limits nesting to 5 levels below the top level (nesting_level 0–5). */
export const MAX_NESTING_LEVEL = 5
/** Gap between sibling orders, so single-group gap-based updates still fit between. */
export const DISPLAY_ORDER_STEP = 1000

const parentOf = (group: MovableGroup | undefined) =>
  group?.parentId ? String(group.parentId) : null

function indexById<T extends MovableGroup>(groups: readonly T[]) {
  return new Map(groups.map((group) => [String(group.id), group]))
}

/** Parent as the trees see it: missing parents (and self-parents) count as top level. */
function effectiveParent(byId: Map<string, MovableGroup>, group: MovableGroup | undefined) {
  const parent = parentOf(group)
  return parent && parent !== String(group?.id) && byId.has(parent) ? parent : null
}

/** Children of `parentId`, in list order. */
export function siblingIds(groups: readonly MovableGroup[], parentId: string | null): string[] {
  const byId = indexById(groups)
  return groups
    .filter((group) => effectiveParent(byId, group) === parentId)
    .map((group) => String(group.id))
}

/** True when `candidateId` is `ancestorId` itself or sits anywhere below it. */
export function isSelfOrDescendant(
  groups: readonly MovableGroup[],
  ancestorId: string,
  candidateId: string | null
): boolean {
  const byId = indexById(groups)
  const seen = new Set<string>()
  for (let id = candidateId; id && !seen.has(id); id = effectiveParent(byId, byId.get(id))) {
    if (id === ancestorId) return true
    seen.add(id)
  }
  return false
}

/** 0 for a top-level group. */
export function depthOf(groups: readonly MovableGroup[], groupId: string | null): number {
  if (!groupId) return -1
  const byId = indexById(groups)
  let depth = 0
  const seen = new Set<string>([groupId])
  for (let id = effectiveParent(byId, byId.get(groupId)); id && !seen.has(id); id = effectiveParent(byId, byId.get(id))) {
    seen.add(id)
    depth++
  }
  return depth
}

/** Levels below `groupId` (0 for a leaf). */
export function subtreeHeight(groups: readonly MovableGroup[], groupId: string): number {
  const byId = indexById(groups)
  const children = new Map<string, string[]>()
  for (const group of groups) {
    const parent = effectiveParent(byId, group)
    if (parent) children.set(parent, [...(children.get(parent) ?? []), String(group.id)])
  }
  const seen = new Set<string>()
  const height = (id: string): number => {
    if (seen.has(id)) return 0
    seen.add(id)
    const kids = children.get(id) ?? []
    return kids.length ? 1 + Math.max(...kids.map(height)) : 0
  }
  return height(groupId)
}

/** Parent a drop would give the group, before validation. */
function targetParent(byId: Map<string, MovableGroup>, move: GroupMove): string | null | undefined {
  if (move.targetId === null) return null
  const target = byId.get(move.targetId)
  if (!target) return undefined
  return move.position === "inside" ? String(target.id) : effectiveParent(byId, target)
}

/**
 * Works out a move, or why it is not allowed: dropping a group on itself or
 * into one of its own descendants (a cycle), nesting deeper than the API
 * allows, or a drop that changes nothing.
 */
export function planGroupMove(
  groups: readonly MovableGroup[],
  move: GroupMove
): { ok: true; plan: GroupMovePlan } | { ok: false; reason: MoveRejection } {
  const byId = indexById(groups)
  const moved = byId.get(move.groupId)
  if (!moved) return { ok: false, reason: "missing" }
  if (move.targetId === move.groupId) return { ok: false, reason: "self" }

  const toParentId = targetParent(byId, move)
  if (toParentId === undefined) return { ok: false, reason: "missing" }
  if (toParentId && isSelfOrDescendant(groups, move.groupId, toParentId))
    return { ok: false, reason: "cycle" }

  const fromParentId = effectiveParent(byId, moved)
  if (toParentId !== fromParentId) {
    const level = depthOf(groups, toParentId) + 1
    if (level + subtreeHeight(groups, move.groupId) > MAX_NESTING_LEVEL)
      return { ok: false, reason: "depth" }
  }

  const before = siblingIds(groups, toParentId)
  const rest = before.filter((id) => id !== move.groupId)
  let index = rest.length
  if (move.targetId !== null && move.position !== "inside") {
    const at = rest.indexOf(move.targetId)
    index = at < 0 ? rest.length : move.position === "before" ? at : at + 1
  }
  const next = [...rest.slice(0, index), move.groupId, ...rest.slice(index)]

  if (toParentId === fromParentId && next.join("\u0000") === before.join("\u0000"))
    return { ok: false, reason: "noop" }

  return {
    ok: true,
    plan: { groupId: move.groupId, fromParentId, toParentId, siblingIds: next }
  }
}

/** Plan that puts everything back the way it was before `plan` was applied. */
export function invertGroupMove(previous: readonly MovableGroup[], plan: GroupMovePlan): GroupMovePlan {
  return {
    groupId: plan.groupId,
    fromParentId: plan.toParentId,
    toParentId: plan.fromParentId,
    siblingIds: siblingIds(previous, plan.fromParentId)
  }
}

/** Absolute, gap-spaced orders for the moved group's new siblings. */
export function displayOrders(plan: GroupMovePlan): DisplayOrderEntry[] {
  return plan.siblingIds.map((groupId, index) => ({
    groupId,
    displayOrder: (index + 1) * DISPLAY_ORDER_STEP
  }))
}

/** Body of PUT /api/v2/groups/display-order/bulk. */
export function displayOrderPayload(plan: GroupMovePlan) {
  return { orders: displayOrders(plan) }
}

export const parentChanged = (plan: GroupMovePlan) => plan.fromParentId !== plan.toParentId

/**
 * The list as the API will return it after the move: the moved group's
 * parent and its siblings' orders updated, and the array re-sorted
 * depth-first so trees built from it (which keep list order) show the move.
 */
export function applyGroupMove<T extends MovableGroup>(groups: readonly T[], plan: GroupMovePlan): T[] {
  const orders = new Map(displayOrders(plan).map((entry) => [entry.groupId, entry.displayOrder]))
  const updated = groups.map((group) => {
    const id = String(group.id)
    if (id !== plan.groupId && !orders.has(id)) return group
    const next = { ...group }
    if (id === plan.groupId) next.parentId = plan.toParentId
    if (orders.has(id)) next.displayOrder = orders.get(id)
    return next
  })

  const byId = indexById(updated)
  const childrenOf = new Map<string | null, T[]>()
  for (const group of updated) {
    const parent = effectiveParent(byId, group)
    childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), group])
  }
  const rank = new Map(plan.siblingIds.map((id, index) => [id, index]))
  const sorted = childrenOf.get(plan.toParentId)
  if (sorted)
    sorted.sort((a, b) => (rank.get(String(a.id)) ?? Infinity) - (rank.get(String(b.id)) ?? Infinity))

  const out: T[] = []
  const placed = new Set<string>()
  const visit = (group: T) => {
    const id = String(group.id)
    if (placed.has(id)) return
    placed.add(id)
    out.push(group)
    for (const child of childrenOf.get(id) ?? []) visit(child)
  }
  for (const root of childrenOf.get(null) ?? []) visit(root)
  // Parent cycles in bad data: keep those groups rather than dropping them.
  for (const group of updated) visit(group)
  return out
}

/**
 * Drop position from the pointer's offset within a row: the top and bottom
 * quarters reorder (line between rows), the middle nests (highlighted row).
 * Rows that only accept "inside" (channel and link drags) always nest.
 */
export function dropPositionFromPointer(
  offsetY: number,
  height: number,
  canReorder: boolean
): DropPosition {
  if (!canReorder || height <= 0) return "inside"
  const ratio = offsetY / height
  if (ratio < 0.25) return "before"
  if (ratio > 0.75) return "after"
  return "inside"
}

/** Human-readable reason for a rejected move (toasts, aria-live). */
export function rejectionMessage(reason: MoveRejection) {
  switch (reason) {
    case "self":
      return "A group can't be moved into itself."
    case "cycle":
      return "A group can't be moved into one of its own subgroups."
    case "depth":
      return `Groups can be nested at most ${MAX_NESTING_LEVEL} levels deep.`
    case "missing":
      return "That group no longer exists."
    default:
      return "Nothing to move."
  }
}

/** Reorder helper for keyboard "Move up/down": the move that swaps with a neighbour. */
export function neighbourMove(
  groups: readonly MovableGroup[],
  groupId: string,
  direction: -1 | 1
): GroupMove | null {
  const byId = indexById(groups)
  const siblings = siblingIds(groups, effectiveParent(byId, byId.get(groupId)))
  const index = siblings.indexOf(groupId)
  const neighbour = siblings[index + direction]
  if (index < 0 || !neighbour) return null
  return { groupId, targetId: neighbour, position: direction < 0 ? "before" : "after" }
}
