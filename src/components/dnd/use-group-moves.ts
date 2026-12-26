import { useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query"
import { useCallback, useMemo, useRef } from "react"

import { createChannel, deleteChannel, updateChannel } from "@/hooks/useQuery/useChannels"
import {
  moveGroupToParent,
  updateGroupsDisplayOrderBulk,
  type Channel,
  type Group
} from "@/hooks/useQuery/useGroups"
import { queryKeys } from "@/hooks/utils/queryKeys"
import {
  applyGroupMove,
  displayOrders,
  invertGroupMove,
  parentChanged,
  planGroupMove,
  rejectionMessage,
  type GroupMove,
  type GroupMovePlan
} from "@/lib/group-moves"

import { isSameChannel, parseChannelIdentity, type ChannelInfo } from "../content/lib/youtube"
import { t } from "@/lib/i18n"

/**
 * Optimistic group / channel moves shared by the YouTube guide and the side
 * panel. Every action patches the React Query caches at once, calls the API,
 * rolls back on failure, and reports through `notify` (each surface has its
 * own toaster) with an Undo action that reverses the move.
 */

export interface MoveNotice {
  variant: "success" | "error" | "info"
  title: string
  description?: string
  undo?: () => void
}

export interface ChannelRecord {
  id: string
  name: string
  channelId?: string
  url?: string
  thumbnail?: string
  contentType?: string
}

export interface GroupRef {
  id: string
  name: string
}

interface Options {
  notify: (notice: MoveNotice) => void
  /** Called after any change settles (e.g. to tell other content scripts). */
  onChanged?: () => void
}

interface GroupsList {
  data: Group[]
}

const OPTIMISTIC_PREFIX = "optimistic:"

const isGroupsList = (value: unknown): value is GroupsList =>
  !!value && typeof value === "object" && Array.isArray((value as GroupsList).data)

const errorMessage = (error: unknown) =>
  (error as { message?: string } | null)?.message || t("commonPleaseTryAgain")

type Snapshot = Array<[QueryKey, unknown]>

function snapshot(queryClient: QueryClient): Snapshot {
  return [
    ...queryClient.getQueriesData({ queryKey: ["groups"] }),
    ...queryClient.getQueriesData({ queryKey: ["group"] })
  ]
}

function restore(queryClient: QueryClient, saved: Snapshot) {
  for (const [key, data] of saved) queryClient.setQueryData(key, data)
}

/** Applies `fn` to a group's channel list in every cache that holds it. */
function patchChannels(
  queryClient: QueryClient,
  groupId: string,
  fn: (channels: Channel[]) => Channel[],
  countDelta: number
) {
  const patch = <T extends { channels?: Channel[]; channelCount?: number }>(group: T): T => ({
    ...group,
    channels: Array.isArray(group.channels) ? fn(group.channels) : group.channels,
    channelCount: Math.max(0, (group.channelCount || 0) + countDelta)
  })
  queryClient.setQueriesData<GroupsList>({ queryKey: ["groups"] }, (old) =>
    isGroupsList(old)
      ? { ...old, data: old.data.map((group) => (String(group.id) === groupId ? patch(group) : group)) }
      : old
  )
  queryClient.setQueryData<Group>(queryKeys.group(groupId), (old) => (old ? patch(old) : old))
}

/** Channels of a group as currently cached (list or single-group query). */
function cachedChannels(queryClient: QueryClient, groupId: string): Channel[] | undefined {
  const single = queryClient.getQueryData<Group>(queryKeys.group(groupId))
  if (Array.isArray(single?.channels)) return single.channels
  for (const [, data] of queryClient.getQueriesData({ queryKey: ["groups"] })) {
    if (!isGroupsList(data)) continue
    const group = data.data.find((g) => String(g.id) === groupId)
    if (Array.isArray(group?.channels)) return group.channels
  }
  return undefined
}

function contains(channels: Channel[] | undefined, value: string | undefined) {
  if (!channels || !value) return false
  const identity = parseChannelIdentity(value)
  if (!identity.ucId && !identity.handle)
    return channels.some((saved) => saved.url === value || saved.channelId === value)
  return channels.some((saved) => isSameChannel(identity, [saved.channelId, saved.url]))
}

function moveTitle(plan: GroupMovePlan, groups: readonly Group[]) {
  const name = (id: string | null) =>
    groups.find((g) => String(g.id) === id)?.name ?? t("commonGroupFallback")
  if (!parentChanged(plan)) return t("dndMovedGroup", name(plan.groupId))
  return plan.toParentId
    ? t("dndMovedGroupInto", [name(plan.groupId), name(plan.toParentId)])
    : t("dndMovedGroupTop", name(plan.groupId))
}

export function useGroupMoves({ notify, onChanged }: Options) {
  const queryClient = useQueryClient()
  const latest = useRef({ notify, onChanged })
  latest.current = { notify, onChanged }

  const settle = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["groups"] })
    queryClient.invalidateQueries({ queryKey: ["group"] })
    queryClient.invalidateQueries({ queryKey: queryKeys.channels() })
    latest.current.onChanged?.()
  }, [queryClient])

  /* ------------------------------------------------------------------------ */
  /* Groups                                                                   */
  /* ------------------------------------------------------------------------ */

  const runGroupPlan = useCallback(
    async (plan: GroupMovePlan, groups: readonly Group[], undoable: boolean): Promise<boolean> => {
      const { notify } = latest.current
      const moved = groups.find((g) => String(g.id) === plan.groupId)
      if (!moved) return false
      await queryClient.cancelQueries({ queryKey: ["groups"] })
      const saved = snapshot(queryClient)
      queryClient.setQueriesData<GroupsList>({ queryKey: ["groups"] }, (old) =>
        isGroupsList(old) ? { ...old, data: applyGroupMove(old.data, plan) } : old
      )
      try {
        if (parentChanged(plan)) await moveGroupToParent(moved, plan.toParentId)
        await updateGroupsDisplayOrderBulk(displayOrders(plan))
        const after = applyGroupMove(groups, plan)
        notify({
          variant: "success",
          title: undoable ? moveTitle(plan, groups) : t("dndMoveUndone"),
          undo: undoable
            ? () => void runGroupPlan(invertGroupMove(groups, plan), after, false)
            : undefined
        })
        return true
      } catch (error) {
        restore(queryClient, saved)
        notify({ variant: "error", title: t("dndMoveGroupError"), description: errorMessage(error) })
        return false
      } finally {
        settle()
      }
    },
    [queryClient, settle]
  )

  /** Validates and runs a drag/menu move. Rejections are reported, no-ops are silent. */
  const moveGroup = useCallback(
    async (groups: readonly Group[], move: GroupMove): Promise<boolean> => {
      const result = planGroupMove(groups, move)
      if (result.ok === false) {
        if (result.reason !== "noop")
          latest.current.notify({ variant: "error", title: t("dndCantMoveThere"), description: rejectionMessage(result.reason) })
        return false
      }
      return runGroupPlan(result.plan, groups, true)
    },
    [runGroupPlan]
  )

  /* ------------------------------------------------------------------------ */
  /* Channels                                                                 */
  /* ------------------------------------------------------------------------ */

  const removeChannel = useCallback(
    async (record: ChannelRecord, group: GroupRef) => {
      const { notify } = latest.current
      await queryClient.cancelQueries({ queryKey: ["groups"] })
      const saved = snapshot(queryClient)
      patchChannels(queryClient, group.id, (list) => list.filter((c) => c.id !== record.id), -1)
      try {
        await deleteChannel({ channelId: record.id })
        notify({ variant: "success", title: t("dndUndone"), description: t("dndRemovedFrom", [record.name, group.name]) })
      } catch (error) {
        restore(queryClient, saved)
        notify({ variant: "error", title: t("quickAddRemoveError", group.name), description: errorMessage(error) })
      } finally {
        settle()
      }
    },
    [queryClient, settle]
  )

  /** Creates a record in `group` (copy, drop of a card/link). */
  const createIn = useCallback(
    async (record: Omit<ChannelRecord, "id">, group: GroupRef, title: string): Promise<boolean> => {
      const { notify } = latest.current
      const identity = record.channelId || record.url
      if (contains(cachedChannels(queryClient, group.id), identity)) {
        notify({ variant: "info", title: t("dndAlreadyIn", [record.name, group.name]) })
        return false
      }
      await queryClient.cancelQueries({ queryKey: ["groups"] })
      const saved = snapshot(queryClient)
      const now = new Date().toISOString()
      const optimistic = {
        id: `${OPTIMISTIC_PREFIX}${group.id}:${identity}`,
        name: record.name,
        channelId: record.channelId ?? identity ?? "",
        url: record.url ?? identity,
        thumbnail: record.thumbnail,
        contentType: record.contentType,
        createdAt: now,
        updatedAt: now
      } as Channel
      patchChannels(queryClient, group.id, (list) => [...list, optimistic], 1)
      try {
        const created = await createChannel({
          name: record.name,
          channelId: record.channelId ?? identity ?? "",
          url: record.url ?? identity ?? "",
          thumbnail: record.thumbnail,
          contentType: record.contentType,
          groupId: group.id
        })
        const real = created?.id ? ({ ...optimistic, ...created } as Channel) : optimistic
        patchChannels(queryClient, group.id, (list) => list.map((c) => (c.id === optimistic.id ? real : c)), 0)
        notify({
          variant: "success",
          title,
          undo: created?.id
            ? () => void removeChannel({ ...record, id: String(created.id) }, group)
            : undefined
        })
        return true
      } catch (error) {
        restore(queryClient, saved)
        notify({ variant: "error", title: t("quickAddAddError", group.name), description: errorMessage(error) })
        return false
      } finally {
        settle()
      }
    },
    [queryClient, removeChannel, settle]
  )

  const relocate = useCallback(
    async (record: ChannelRecord, from: GroupRef, to: GroupRef, undoable: boolean): Promise<boolean> => {
      const { notify } = latest.current
      await queryClient.cancelQueries({ queryKey: ["groups"] })
      const saved = snapshot(queryClient)
      const existing = cachedChannels(queryClient, from.id)?.find((c) => c.id === record.id)
      patchChannels(queryClient, from.id, (list) => list.filter((c) => c.id !== record.id), -1)
      patchChannels(
        queryClient,
        to.id,
        (list) => [...list, (existing ?? { ...record, createdAt: "", updatedAt: "" }) as Channel],
        1
      )
      try {
        await updateChannel(record.id, { id: record.id, groupId: to.id })
        notify({
          variant: "success",
          title: undoable ? t("dndMovedChannel", [record.name, to.name]) : t("dndMoveUndone"),
          undo: undoable ? () => void relocate(record, to, from, false) : undefined
        })
        return true
      } catch (error) {
        restore(queryClient, saved)
        notify({ variant: "error", title: t("dndMoveChannelError", record.name), description: errorMessage(error) })
        return false
      } finally {
        settle()
      }
    },
    [queryClient, settle]
  )

  /** Moves (or with `copy`, copies) a saved channel record to another group. */
  const moveChannel = useCallback(
    async ({
      channel,
      from,
      to,
      copy = false
    }: {
      channel: ChannelRecord
      from: GroupRef
      to: GroupRef
      copy?: boolean
    }): Promise<boolean> => {
      if (from.id === to.id || channel.id.startsWith(OPTIMISTIC_PREFIX)) return false
      if (contains(cachedChannels(queryClient, to.id), channel.channelId || channel.url)) {
        latest.current.notify({ variant: "info", title: t("dndAlreadyIn", [channel.name, to.name]) })
        return false
      }
      if (copy) {
        const { id: _id, ...rest } = channel
        return createIn(rest, to, t("dndCopiedChannel", [channel.name, to.name]))
      }
      return relocate(channel, from, to, true)
    },
    [createIn, queryClient, relocate]
  )

  /** Adds a channel found on the page (dropped card or link) to a group. */
  const addChannel = useCallback(
    (info: ChannelInfo, group: GroupRef) =>
      createIn(
        {
          name: info.channelName || info.channelId,
          channelId: info.channelId,
          url: info.channelId,
          thumbnail: info.thumbnail || undefined
        },
        group,
        t("dndAddedChannel", [info.channelName || info.channelId, group.name])
      ),
    [createIn]
  )

  return useMemo(
    () => ({ moveGroup, moveChannel, addChannel }),
    [moveGroup, moveChannel, addChannel]
  )
}
