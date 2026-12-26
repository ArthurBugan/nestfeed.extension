import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useMemo, useRef, useState } from "react"

import { createChannel, deleteChannel } from "@/hooks/useQuery/useChannels"
import {
  useCreateGroup,
  useGroups,
  type Channel,
  type Group,
  type GroupsResponse
} from "@/hooks/useQuery/useGroups"
import { queryKeys } from "@/hooks/utils/queryKeys"

import { DEFAULT_GROUP_ICON, GROUPS_LIMIT } from "../lib/constants"
import { notifyGroupsChanged } from "../lib/events"
import { buildGroupTree, flattenGroupTree, type FlatGroup } from "../lib/group-tree"
import { isSameChannel, type ChannelInfo } from "../lib/youtube"
import { useToast } from "../toast"
import { t } from "@/lib/i18n"

/** Same params as before: one request returns every group with its channels. */
export const GROUPS_PARAMS = { limit: GROUPS_LIMIT, includeChannels: true }
const GROUPS_KEY = ["groups", GROUPS_PARAMS]

const OPTIMISTIC_PREFIX = "optimistic:"

const errorMessage = (error: unknown) =>
  (error as { message?: string } | null)?.message || t("commonPleaseTryAgain")

type GroupRef = Pick<FlatGroup, "id" | "name">

/**
 * Membership state and mutations for the quick-add popover. Toggling is
 * optimistic: the cached groups list is patched immediately (so the checkbox
 * and the trigger label update at once) and rolled back if the request fails.
 */
export function useQuickAdd(channel: ChannelInfo) {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const groupsQuery = useGroups(GROUPS_PARAMS)
  const createGroupMutation = useCreateGroup()
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set())
  const pendingRef = useRef(new Set<string>())

  const groups = useMemo(
    () => flattenGroupTree(buildGroupTree(groupsQuery.data?.data)),
    [groupsQuery.data?.data]
  )

  /** groupId → the saved channel record for the current channel. */
  const memberships = useMemo(() => {
    const map = new Map<string, Channel>()
    if (!channel.ucId && !channel.handle) return map
    for (const group of groups) {
      const record = group.channels.find((saved) =>
        isSameChannel(channel, [saved.channelId, saved.url])
      )
      if (record) map.set(group.id, record)
    }
    return map
  }, [groups, channel])

  const patchGroup = useCallback(
    (groupId: string, patch: (group: Group) => Group) => {
      queryClient.setQueryData<GroupsResponse>(GROUPS_KEY, (old) =>
        old
          ? {
              ...old,
              data: old.data.map((group) =>
                String(group.id) === groupId ? patch(group) : group
              )
            }
          : old
      )
    },
    [queryClient]
  )

  const insertRecord = useCallback(
    (groupId: string, record: Channel) =>
      patchGroup(groupId, (group) => ({
        ...group,
        channels: [...(group.channels ?? []), record],
        channelCount: (group.channelCount || 0) + 1
      })),
    [patchGroup]
  )

  const removeRecord = useCallback(
    (groupId: string, recordId: string) =>
      patchGroup(groupId, (group) => ({
        ...group,
        channels: (group.channels ?? []).filter((c) => c.id !== recordId),
        channelCount: Math.max(0, (group.channelCount || 0) - 1)
      })),
    [patchGroup]
  )

  const refresh = useCallback(
    (groupId: string) => {
      queryClient.invalidateQueries({ queryKey: ["groups"] })
      queryClient.invalidateQueries({ queryKey: queryKeys.group(groupId) })
      queryClient.invalidateQueries({ queryKey: queryKeys.channels() })
      notifyGroupsChanged()
    },
    [queryClient]
  )

  /** Runs one mutation per group at a time. */
  const track = useCallback(async (groupId: string, task: () => Promise<void>) => {
    if (pendingRef.current.has(groupId)) return
    pendingRef.current.add(groupId)
    setPending(new Set(pendingRef.current))
    try {
      await task()
    } finally {
      pendingRef.current.delete(groupId)
      setPending(new Set(pendingRef.current))
    }
  }, [])

  // add/remove reference each other through refs for the toast "Undo" actions.
  const addRef = useRef<(group: GroupRef) => Promise<void>>(null)
  const removeRef = useRef<(group: GroupRef, record: Channel) => Promise<void>>(null)

  const add = useCallback(
    (group: GroupRef) =>
      track(group.id, async () => {
        if (!channel.channelId) return
        await queryClient.cancelQueries({ queryKey: GROUPS_KEY })
        const now = new Date().toISOString()
        const optimistic: Channel = {
          id: `${OPTIMISTIC_PREFIX}${group.id}`,
          name: channel.channelName || channel.channelId,
          channelId: channel.channelId,
          url: channel.channelId,
          thumbnail: channel.thumbnail,
          createdAt: now,
          updatedAt: now
        }
        insertRecord(group.id, optimistic)
        try {
          const created = await createChannel({
            name: channel.channelName || channel.channelId,
            channelId: channel.channelId,
            url: channel.channelId,
            thumbnail: channel.thumbnail,
            groupId: group.id
          })
          // Swap in the real record so "Undo" can delete it right away.
          removeRecord(group.id, optimistic.id)
          insertRecord(group.id, created?.id ? { ...optimistic, ...created } : optimistic)
          toast({
            variant: "success",
            title: t("quickAddAddedTo", group.name),
            action: created?.id
              ? {
                  label: t("commonUndo"),
                  onClick: () =>
                    removeRef.current?.(group, { ...optimistic, ...created })
                }
              : undefined
          })
        } catch (error) {
          removeRecord(group.id, optimistic.id)
          toast({
            variant: "error",
            title: t("quickAddAddError", group.name),
            description: errorMessage(error)
          })
        } finally {
          refresh(group.id)
        }
      }),
    [channel, insertRecord, queryClient, refresh, removeRecord, toast, track]
  )

  const remove = useCallback(
    (group: GroupRef, record: Channel) =>
      track(group.id, async () => {
        if (record.id.startsWith(OPTIMISTIC_PREFIX)) return
        await queryClient.cancelQueries({ queryKey: GROUPS_KEY })
        removeRecord(group.id, record.id)
        try {
          await deleteChannel({ channelId: record.id })
          toast({
            variant: "success",
            title: t("quickAddRemovedFrom", group.name),
            action: { label: t("commonUndo"), onClick: () => addRef.current?.(group) }
          })
        } catch (error) {
          insertRecord(group.id, record)
          toast({
            variant: "error",
            title: t("quickAddRemoveError", group.name),
            description: errorMessage(error)
          })
        } finally {
          refresh(group.id)
        }
      }),
    [insertRecord, queryClient, refresh, removeRecord, toast, track]
  )

  addRef.current = add
  removeRef.current = remove

  const toggle = useCallback(
    (group: GroupRef) => {
      const record = memberships.get(group.id)
      return record ? remove(group, record) : add(group)
    },
    [add, memberships, remove]
  )

  /** Creates a group with the typed name, then adds the channel to it. */
  const createAndAdd = useCallback(
    async (rawName: string): Promise<boolean> => {
      const name = rawName.trim()
      if (!name || createGroupMutation.isPending) return false
      try {
        const group = await createGroupMutation.mutateAsync({
          name,
          icon: DEFAULT_GROUP_ICON
        })
        notifyGroupsChanged()
        if (group?.id) {
          await add({ id: String(group.id), name: group.name || name })
        } else {
          toast({ variant: "success", title: t("quickAddCreated", name) })
        }
        return true
      } catch (error) {
        toast({
          variant: "error",
          title: t("quickAddCreateError"),
          description: errorMessage(error)
        })
        return false
      }
    },
    [add, createGroupMutation, toast]
  )

  return {
    groups,
    memberships,
    pending,
    isLoading: groupsQuery.isPending,
    isError: groupsQuery.isError,
    retry: groupsQuery.refetch,
    toggle,
    createAndAdd,
    isCreating: createGroupMutation.isPending
  }
}
