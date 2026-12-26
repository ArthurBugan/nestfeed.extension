import { useEffect } from "react"

import { useAllChannels } from "@/hooks/useQuery/useChannels"

import { ChannelRow } from "./channel-row"
import { ErrorState } from "./error-state"
import { SectionLabel } from "./section-label"
import { ChannelListSkeleton } from "./skeletons"
import { t } from "@/lib/i18n"

/**
 * Server-side channel search. Only mounted for queries of 2+ characters so the
 * underlying (always enabled) query never fetches the full channel list.
 */
export function ChannelSearchResults({
  query,
  onResultCount
}: {
  query: string
  onResultCount?: (count: number | null) => void
}) {
  const { data, isLoading, isError, refetch, isFetching } = useAllChannels({
    search: query,
    limit: 25
  })
  const channels = Array.isArray(data?.data) ? data.data : []

  const resultCount = isLoading || isError ? null : channels.length

  useEffect(() => {
    onResultCount?.(resultCount)
  }, [onResultCount, resultCount])

  useEffect(() => () => onResultCount?.(null), [onResultCount])

  if (!isLoading && !isError && channels.length === 0) return null

  return (
    <section aria-label={t("commonChannels")} className="px-2 pb-2">
      <SectionLabel count={isLoading ? undefined : channels.length}>
        {t("commonChannels")}
      </SectionLabel>
      {isLoading ? (
        <ChannelListSkeleton rows={3} />
      ) : isError ? (
        <ErrorState
          compact
          title={t("panelChannelSearchFailed")}
          onRetry={() => refetch()}
          retrying={isFetching}
        />
      ) : (
        <ul className="space-y-px">
          {channels.map((channel) => (
            <ChannelRow key={channel.id} channel={channel} showGroup />
          ))}
        </ul>
      )}
    </section>
  )
}
