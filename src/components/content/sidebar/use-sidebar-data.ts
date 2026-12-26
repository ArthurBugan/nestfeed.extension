import { useQueryClient } from "@tanstack/react-query"
import { createContext, useContext, useEffect, useMemo } from "react"

import type { Channel, Group } from "@/hooks/useQuery/useGroups"
import { useGroups } from "@/hooks/useQuery/useGroups"
import { useUser } from "@/hooks/useQuery/useUser"

import { GROUPS_LIMIT } from "../lib/constants"
import { onGroupsChanged } from "../lib/events"
import { buildGroupTree } from "../lib/group-tree"

/**
 * Channels per group id, from the single `include=channels` list request.
 * `undefined` means the list did not carry that group's channels (older API),
 * so the row falls back to fetching the group on its own.
 */
export type ChannelsById = ReadonlyMap<string, Channel[] | undefined>

export function channelsByGroupId(groups: Group[] | undefined | null): ChannelsById {
  const map = new Map<string, Channel[] | undefined>()
  for (const group of groups ?? []) {
    map.set(String(group.id), Array.isArray(group.channels) ? group.channels : undefined)
  }
  return map
}

const EMPTY_GROUPS: Group[] = []

export const ChannelsContext = createContext<ChannelsById>(new Map())
export const useGroupChannels = (groupId: string) =>
  useContext(ChannelsContext).get(groupId)

/** Everything the guide section and the mini-guide entry need, from one request. */
export function useSidebarData() {
  const queryClient = useQueryClient()
  const { userData, loading: isLoadingUser } = useUser()
  const signedIn = !!userData
  // One request for groups *and* their channels instead of one per opened group.
  const groupsQuery = useGroups({ limit: GROUPS_LIMIT, includeChannels: true })

  const groups = groupsQuery.data?.data
  const tree = useMemo(() => buildGroupTree(groups), [groups])
  const channelsById = useMemo(() => channelsByGroupId(groups), [groups])

  // Another content script (quick-add, add-website) changed group membership.
  useEffect(
    () =>
      onGroupsChanged(() => {
        queryClient.invalidateQueries({ queryKey: ["groups"] })
        queryClient.invalidateQueries({ queryKey: ["group"] })
      }),
    [queryClient]
  )

  return {
    signedIn,
    isLoading: isLoadingUser || (signedIn && groupsQuery.isPending),
    isError: signedIn && groupsQuery.isError,
    refetch: () => groupsQuery.refetch(),
    tree,
    /** The flat list as the API returned it (drag & drop needs every field). */
    groups: groups ?? EMPTY_GROUPS,
    total: groups?.length ?? 0,
    channelsById
  }
}
