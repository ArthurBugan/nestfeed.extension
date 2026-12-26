import { useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query"
import { useMemo } from "react"

import { getGroup, useGroups, type Group } from "@/hooks/useQuery/useGroups"
import { queryKeys } from "@/hooks/utils/queryKeys"

import { GROUPS_LIMIT } from "../lib/constants"
import { buildGroupTree } from "../lib/group-tree"
import { resolveHandle } from "../lib/youtube"
import { collectGroupChannels, findGroupNode } from "../feed-filter/match"
import { createLimiter, getFeedChannels, mergeFeedVideos, type FeedChannel } from "./feed-utils"
import { parseChannelFeed, type FeedVideo } from "./rss"

/** Feeds fetched at once; YouTube rate-limits bursts of feed requests. */
const FEED_CONCURRENCY = 4
const FEED_STALE_TIME = 10 * 60 * 1000
const limit = createLimiter(FEED_CONCURRENCY)

export class ChannelFeedError extends Error {}

/** Latest uploads of one channel from its public feed (same-origin fetch). */
export async function fetchChannelFeed(
  channel: FeedChannel,
  signal?: AbortSignal
): Promise<FeedVideo[]> {
  return limit(async () => {
    const ucId = channel.ucId ?? (channel.handle ? await resolveHandle(channel.handle) : null)
    if (!ucId) throw new ChannelFeedError(`Couldn't find channel ${channel.key}`)
    const res = await fetch(`/feeds/videos.xml?channel_id=${ucId}`, {
      signal,
      credentials: "omit"
    })
    if (!res.ok) throw new ChannelFeedError(`Feed request failed (${res.status})`)
    return parseChannelFeed(await res.text(), channel.key)
  })
}

type FeedResult = UseQueryResult<FeedVideo[]>

/** Stable (module-level) so TanStack Query memoizes the combined result. */
function combineFeeds(results: FeedResult[]) {
  return {
    videos: mergeFeedVideos(results.map((result) => result.data)),
    settled: results.filter((result) => result.isSuccess || result.isError).length,
    failed: results.map((result) => result.isError),
    isFetching: results.some((result) => result.isFetching),
    refetchFailed: () => {
      for (const result of results) if (result.isError) void result.refetch()
    }
  }
}

export interface GroupFeedData {
  group: Pick<Group, "id" | "name" | "icon"> | null
  channels: FeedChannel[]
  videos: FeedVideo[]
  /** The group itself is still loading. */
  isGroupLoading: boolean
  groupError: unknown
  /** Channel feeds settled (loaded or failed) so far. */
  settled: number
  failedChannels: FeedChannel[]
  /** At least one channel feed is still loading. */
  isFetchingFeeds: boolean
  refetch: () => void
}

/**
 * Everything the group feed view shows: the group (its own channels from the
 * group endpoint, plus subgroup channels from the groups list), then one
 * cached feed query per channel so results stream in as each one arrives and
 * a failing channel never takes the others down.
 */
export function useGroupFeed(groupId: string | null): GroupFeedData {
  const groupQuery = useQuery({
    queryKey: queryKeys.group(groupId),
    queryFn: () => getGroup(groupId!),
    enabled: !!groupId,
    retry: 1
  })
  const listQuery = useGroups({ limit: GROUPS_LIMIT, includeChannels: true })

  const listNode = useMemo(() => {
    if (!groupId) return null
    return findGroupNode(buildGroupTree(listQuery.data?.data), groupId)
  }, [groupId, listQuery.data?.data])

  const channels = useMemo(
    () =>
      getFeedChannels([
        ...(groupQuery.data?.channels ?? []),
        ...collectGroupChannels(listNode)
      ]),
    [groupQuery.data?.channels, listNode]
  )

  const feeds = useQueries({
    queries: channels.map((channel) => ({
      queryKey: ["group-feed", "channel", channel.key] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchChannelFeed(channel, signal),
      staleTime: FEED_STALE_TIME,
      gcTime: 3 * FEED_STALE_TIME,
      retry: 1,
      refetchOnWindowFocus: false
    })),
    combine: combineFeeds
  })

  const group =
    groupQuery.data ??
    (listNode ? { id: listNode.id, name: listNode.name, icon: listNode.icon } : null)

  return {
    group: group ? { id: String(group.id), name: group.name, icon: group.icon } : null,
    channels,
    isGroupLoading: !group && (groupQuery.isPending || listQuery.isPending) && !!groupId,
    groupError: !group ? (groupQuery.error ?? listQuery.error) : null,
    videos: feeds.videos,
    settled: feeds.settled,
    failedChannels: channels.filter((_, i) => feeds.failed[i]),
    isFetchingFeeds: feeds.isFetching,
    refetch: () => {
      void groupQuery.refetch()
      feeds.refetchFailed()
    }
  }
}
