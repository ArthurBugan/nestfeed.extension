import { useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query"
import { useEffect, useMemo } from "react"

import { getGroup, useGroups, type Group } from "@/hooks/useQuery/useGroups"
import { queryKeys } from "@/hooks/utils/queryKeys"

import { GROUPS_LIMIT } from "../lib/constants"
import { getCustomLinks, type CustomLink } from "../lib/custom-link"
import { buildGroupTree } from "../lib/group-tree"
import { resolveHandle } from "../lib/youtube"
import { collectGroupChannels, findGroupNode } from "../feed-filter/match"
import { createLimiter, getFeedChannels, mergeFeedVideos, type FeedChannel } from "./feed-utils"
import { parseChannelFeed, type FeedVideo } from "./rss"
import { saveDigests, toDigest, type DigestMap } from "./seen"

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
    /** dataUpdatedAt per channel (0 while it has no data). */
    updatedAt: results.map((result) => (result.isSuccess ? result.dataUpdatedAt : 0)),
    data: results.map((result) => result.data),
    isFetching: results.some((result) => result.isFetching),
    refetchFailed: () => {
      for (const result of results) if (result.isError) void result.refetch()
    }
  }
}

export interface GroupFeedData {
  group: Pick<Group, "id" | "name" | "icon"> | null
  channels: FeedChannel[]
  /** Saved pages and other non-YouTube entries, subgroups included. */
  links: CustomLink[]
  videos: FeedVideo[]
  /** The group itself is still loading. */
  isGroupLoading: boolean
  groupError: unknown
  /** Channel feeds settled (loaded or failed) so far. */
  settled: number
  failedChannels: FeedChannel[]
  /** At least one channel feed is still loading. */
  isFetchingFeeds: boolean
  /**
   * When the oldest loaded channel feed was fetched: every upload before this
   * moment that the feeds carry is in `videos`. null until one has loaded.
   */
  fetchedAt: number | null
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

  // The group's own entries (group endpoint) plus every subgroup's (list).
  const entries = useMemo(
    () => [...(groupQuery.data?.channels ?? []), ...collectGroupChannels(listNode)],
    [groupQuery.data?.channels, listNode]
  )
  const channels = useMemo(() => getFeedChannels(entries), [entries])
  const links = useMemo(() => getCustomLinks(entries), [entries])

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

  // Share what we just fetched with the guide's unread counts (other scripts).
  const updatedKey = feeds.updatedAt.join(",")
  useEffect(() => {
    const updates: DigestMap = {}
    channels.forEach((channel, i) => {
      const data = feeds.data[i]
      if (data && feeds.updatedAt[i]) updates[channel.key] = toDigest(data, feeds.updatedAt[i])
    })
    if (Object.keys(updates).length) saveDigests(updates)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updatedKey, channels])

  const loadedAt = feeds.updatedAt.filter(Boolean)

  const group =
    groupQuery.data ??
    (listNode ? { id: listNode.id, name: listNode.name, icon: listNode.icon } : null)

  return {
    group: group ? { id: String(group.id), name: group.name, icon: group.icon } : null,
    channels,
    links,
    isGroupLoading: !group && (groupQuery.isPending || listQuery.isPending) && !!groupId,
    groupError: !group ? (groupQuery.error ?? listQuery.error) : null,
    videos: feeds.videos,
    settled: feeds.settled,
    failedChannels: channels.filter((_, i) => feeds.failed[i]),
    isFetchingFeeds: feeds.isFetching,
    fetchedAt: loadedAt.length ? Math.min(...loadedAt) : null,
    refetch: () => {
      void groupQuery.refetch()
      feeds.refetchFailed()
    }
  }
}
