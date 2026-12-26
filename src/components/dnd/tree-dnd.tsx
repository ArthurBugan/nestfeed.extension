import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode
} from "react"

import type { Group } from "@/hooks/useQuery/useGroups"
import {
  TREE_DRAG_MIME,
  dropPositionFromPointer,
  planGroupMove,
  rejectionMessage,
  type DropPosition,
  type GroupMove
} from "@/lib/group-moves"

import type { ChannelInfo } from "../content/lib/youtube"
import { useGroupMoves, type ChannelRecord, type GroupRef, type MoveNotice } from "./use-group-moves"

/**
 * Drag & drop for a group tree (the YouTube guide section and the side panel):
 * - group rows reorder (drop on the top/bottom edge of a row) or nest (drop on
 *   the middle of a row), never into their own subtree;
 * - channel rows move to another group (copy with Alt/Option);
 * - with `links`, links dropped on a group (video cards, channel links, links
 *   from other tabs) add that channel to the group.
 * Rows get their handlers from `useTreeDnd()`; outside the provider (tests,
 * the mini guide) the context is null and rows are plain. Every action also
 * has a menu alternative in the rows ("Move…"), which calls `moveGroup` /
 * `moveChannel` directly.
 */

export type TreeDragItem =
  | { kind: "group"; id: string; name: string }
  | { kind: "channel"; record: ChannelRecord; from: GroupRef }

export interface DropIndicator {
  targetId: string
  position: DropPosition
  /** "copy" while Alt/Option is held over a channel drop, or for links. */
  effect: "move" | "copy"
}

export interface TargetInfo {
  id: string
  name: string
  /** Expanded rows only accept "before"/"inside": "after" would land below their children. */
  open: boolean
  expandable: boolean
  expand: () => void
}

export interface TreeDnd {
  groups: readonly Group[]
  item: TreeDragItem | null
  indicator: DropIndicator | null
  busyGroupId: string | null
  groupRowProps: (target: TargetInfo) => {
    draggable: boolean
    onDragStart: (event: DragEvent<HTMLElement>) => void
    onDragEnd: () => void
    onDragOver: (event: DragEvent<HTMLElement>) => void
    onDragLeave: (event: DragEvent<HTMLElement>) => void
    onDrop: (event: DragEvent<HTMLElement>) => void
  }
  channelDragProps: (record: ChannelRecord, from: GroupRef) => {
    onDragStart: (event: DragEvent<HTMLElement>) => void
    onDragEnd: () => void
  }
  moveGroup: (move: GroupMove) => Promise<boolean>
  moveChannel: (args: { channel: ChannelRecord; from: GroupRef; to: GroupRef; copy?: boolean }) => Promise<boolean>
  announce: (message: string) => void
}

const TreeDndContext = createContext<TreeDnd | null>(null)
export const useTreeDnd = () => useContext(TreeDndContext)

const SPRING_OPEN_MS = 700

const sameIndicator = (a: DropIndicator | null, b: DropIndicator | null) =>
  a === b || (!!a && !!b && a.targetId === b.targetId && a.position === b.position && a.effect === b.effect)

/** Accepting links (and what they resolve to) is up to the surface. */
export interface LinkDrops {
  /** Whether a drag with these types is a link worth accepting. */
  accepts: (types: readonly string[]) => boolean
  /** The types worth copying out of the DataTransfer on drop. */
  types: string[]
  resolve: (data: Pick<DataTransfer, "getData">) => Promise<ChannelInfo | null>
}

export function TreeDndProvider({
  groups,
  notify,
  onChanged,
  onDropped,
  links,
  children
}: {
  /** The flat groups list, as the API returned it. */
  groups: readonly Group[]
  notify: (notice: MoveNotice) => void
  /** After any change settles (e.g. to tell other content scripts). */
  onChanged?: () => void
  /** Called after something is dropped (e.g. to keep the section open). */
  onDropped?: () => void
  links?: LinkDrops
  children: ReactNode
}) {
  const [item, setItem] = useState<TreeDragItem | null>(null)
  const [indicator, setIndicatorState] = useState<DropIndicator | null>(null)
  const [busyGroupId, setBusyGroupId] = useState<string | null>(null)
  const [message, setMessage] = useState("")
  const spring = useRef<{ id: string; timer: number } | null>(null)

  const latest = useRef({ groups, item, onDropped, links, notify })
  latest.current = { groups, item, onDropped, links, notify }

  const notifyLatest = useCallback((notice: MoveNotice) => latest.current.notify(notice), [])
  const moves = useGroupMoves({ notify: notifyLatest, onChanged })

  const announce = useCallback((text: string) => {
    // Re-set even when unchanged so screen readers repeat it.
    setMessage("")
    window.setTimeout(() => setMessage(text), 30)
  }, [])

  const setIndicator = useCallback((next: DropIndicator | null) => {
    setIndicatorState((prev) => (sameIndicator(prev, next) ? prev : next))
  }, [])

  const cancelSpring = useCallback(() => {
    if (spring.current) window.clearTimeout(spring.current.timer)
    spring.current = null
  }, [])

  const endDrag = useCallback(() => {
    cancelSpring()
    setItem(null)
    setIndicator(null)
  }, [cancelSpring, setIndicator])

  /** The drop a pointer position over `target` would make, or null when not allowed. */
  const resolveDrop = useCallback(
    (event: DragEvent<HTMLElement>, target: TargetInfo): DropIndicator | null => {
      const { item, groups } = latest.current
      if (item?.kind === "group") {
        const rect = event.currentTarget.getBoundingClientRect()
        let position = dropPositionFromPointer(event.clientY - rect.top, rect.height, true)
        if (position === "after" && target.open) position = "inside"
        const plan = planGroupMove(groups, { groupId: item.id, targetId: target.id, position })
        return plan.ok ? { targetId: target.id, position, effect: "move" } : null
      }
      if (item?.kind === "channel") {
        if (item.from.id === target.id) return null
        return { targetId: target.id, position: "inside", effect: event.altKey ? "copy" : "move" }
      }
      const { links } = latest.current
      if (links && event.dataTransfer && links.accepts(Array.from(event.dataTransfer.types)))
        return { targetId: target.id, position: "inside", effect: "copy" }
      return null
    },
    []
  )

  const groupRowProps = useCallback(
    (target: TargetInfo) => ({
      draggable: true,
      onDragStart: (event: DragEvent<HTMLElement>) => {
        // Channel rows inside an expanded group start their own drag.
        if (latest.current.item) return
        event.stopPropagation()
        event.dataTransfer.effectAllowed = "move"
        event.dataTransfer.setData(TREE_DRAG_MIME, `group:${target.id}`)
        event.dataTransfer.setData("text/plain", target.name)
        setItem({ kind: "group", id: target.id, name: target.name })
        announce(
          `Picked up ${target.name}. Drop on the edge of a group to reorder, or on a group to put it inside. Press Escape to cancel.`
        )
      },
      onDragEnd: endDrag,
      onDragOver: (event: DragEvent<HTMLElement>) => {
        const drop = resolveDrop(event, target)
        if (!drop) {
          if (latest.current.item) event.dataTransfer.dropEffect = "none"
          setIndicator(null)
          cancelSpring()
          return
        }
        event.preventDefault()
        event.stopPropagation()
        event.dataTransfer.dropEffect = drop.effect
        setIndicator(drop)
        // Spring-loaded folders: hovering a collapsed group opens it.
        if (drop.position === "inside" && target.expandable && !target.open) {
          if (spring.current?.id !== target.id) {
            cancelSpring()
            spring.current = {
              id: target.id,
              timer: window.setTimeout(() => {
                spring.current = null
                target.expand()
              }, SPRING_OPEN_MS)
            }
          }
        } else if (spring.current?.id === target.id) {
          cancelSpring()
        }
      },
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        const next = event.relatedTarget as Node | null
        if (next && event.currentTarget.contains(next)) return
        setIndicatorState((prev) => (prev?.targetId === target.id ? null : prev))
        if (spring.current?.id === target.id) cancelSpring()
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        const drop = resolveDrop(event, target)
        const { item } = latest.current
        event.preventDefault()
        event.stopPropagation()
        endDrag()
        if (!drop) {
          if (item?.kind === "group") {
            const result = planGroupMove(latest.current.groups, {
              groupId: item.id,
              targetId: target.id,
              position: "inside"
            })
            if (result.ok === false && result.reason !== "noop") announce(rejectionMessage(result.reason))
          }
          return
        }
        latest.current.onDropped?.()
        const to = { id: target.id, name: target.name }
        if (item?.kind === "group") {
          void moves.moveGroup(latest.current.groups, {
            groupId: item.id,
            targetId: target.id,
            position: drop.position
          })
        } else if (item?.kind === "channel") {
          void moves.moveChannel({ channel: item.record, from: item.from, to, copy: drop.effect === "copy" })
        } else {
          const data = event.dataTransfer
          // DataTransfer is only readable during the event: copy what we need now.
          const links = latest.current.links
          if (!links) return
          const copied = new Map(links.types.map((type) => [type, data.getData(type)]))
          const snapshot = { getData: (type: string) => copied.get(type) ?? "" }
          setBusyGroupId(target.id)
          announce(`Adding channel to ${target.name}…`)
          void links
            .resolve(snapshot)
            .then((info) => {
              if (!info) {
                latest.current.notify({
                  variant: "error",
                  title: "Couldn't find a YouTube channel in that link",
                  description: "Drop a video, a Short or a channel link."
                })
                return
              }
              return moves.addChannel(info, to)
            })
            .finally(() => setBusyGroupId((prev) => (prev === target.id ? null : prev)))
        }
      }
    }),
    [announce, cancelSpring, endDrag, moves, resolveDrop, setIndicator]
  )

  const channelDragProps = useCallback(
    (record: ChannelRecord, from: GroupRef) => ({
      onDragStart: (event: DragEvent<HTMLElement>) => {
        event.stopPropagation()
        event.dataTransfer.effectAllowed = "copyMove"
        event.dataTransfer.setData(TREE_DRAG_MIME, `channel:${record.id}`)
        setItem({ kind: "channel", record, from })
        announce(
          `Picked up ${record.name}. Drop on another group to move it, hold Alt or Option to copy. Press Escape to cancel.`
        )
      },
      onDragEnd: endDrag
    }),
    [announce, endDrag]
  )

  const moveGroup = useCallback(
    (move: GroupMove) => moves.moveGroup(latest.current.groups, move),
    [moves]
  )

  const value = useMemo<TreeDnd>(
    () => ({
      groups,
      item,
      indicator,
      busyGroupId,
      groupRowProps,
      channelDragProps,
      moveGroup,
      moveChannel: moves.moveChannel,
      announce
    }),
    [groups, item, indicator, busyGroupId, groupRowProps, channelDragProps, moveGroup, moves.moveChannel, announce]
  )

  return (
    <TreeDndContext.Provider value={value}>
      {children}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {message}
      </p>
    </TreeDndContext.Provider>
  )
}
