import { useMutation, useQueryClient } from "@tanstack/react-query"

import { apiClient } from "@/hooks/api/api-client"
import { useCreateChannel } from "@/hooks/useQuery/useChannels"
import { queryKeys } from "@/hooks/utils/queryKeys"

interface PageMetadata {
  title?: string
  thumbnail?: string
}

interface AddPageInput {
  url: string
  groupId: string
}

/** Best-effort title/thumbnail lookup through the API proxy. */
async function fetchPageMetadata(url: string): Promise<PageMetadata> {
  try {
    const response = await apiClient.post<{ data?: PageMetadata }>(
      "/api/v3/proxy/fetch-url",
      { url }
    )
    return response?.data ?? {}
  } catch (error) {
    console.warn("Proxy fetch failed, using URL as name:", error)
    return {}
  }
}

/**
 * Saves any web page as a "website" channel of a group. Also refreshes the
 * group's channel list and the group counts, which `useCreateChannel` alone
 * does not invalidate.
 */
export function useAddPage() {
  const queryClient = useQueryClient()
  const createChannel = useCreateChannel()

  return useMutation({
    mutationFn: async ({ url, groupId }: AddPageInput) => {
      const meta = await fetchPageMetadata(url)
      return createChannel.mutateAsync({
        groupId,
        name: meta.title || url,
        channelId: url,
        url,
        thumbnail: meta.thumbnail || undefined,
        contentType: "website"
      })
    },
    onSuccess: (_channel, { groupId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.group(groupId) })
      queryClient.invalidateQueries({ queryKey: queryKeys.groups() })
    }
  })
}
