import { Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useGroup } from "@/hooks/useQuery/useGroups"

import { ChannelRow } from "./channel-row"
import { ErrorState } from "./error-state"
import { usePanelActions } from "./panel-actions"
import { ChannelListSkeleton } from "./skeletons"
import { t } from "@/lib/i18n"

/** Lazily loads and lists the channels of an expanded group. */
export function GroupChannels({
  groupId,
  expectedCount,
  hideEmpty = false
}: {
  groupId: string
  expectedCount: number
  /** Parent groups exist to hold sub-groups; an empty channel list is normal. */
  hideEmpty?: boolean
}) {
  const { addPage } = usePanelActions()
  const { data, isLoading, isError, refetch, isFetching } = useGroup(groupId)

  if (isLoading) {
    return <ChannelListSkeleton rows={Math.min(Math.max(expectedCount, 1), 4)} />
  }

  if (isError) {
    return (
      <ErrorState
        compact
        title={t("commonChannelsLoadError")}
        onRetry={() => refetch()}
        retrying={isFetching}
        className="my-1"
      />
    )
  }

  const channels = data?.channels ?? []

  if (channels.length === 0) {
    if (hideEmpty) return null
    return (
      <div className="flex items-center justify-between gap-2 py-1 pl-2 pr-1 text-xs text-muted-foreground">
        <span>{t("commonNoChannelsYet")}</span>
        <Button
          variant="ghost"
          size="xs"
          className="text-muted-foreground"
          onClick={() => addPage(groupId)}>
          <Plus />
          {t("panelAddPage")}
        </Button>
      </div>
    )
  }

  return (
    <ul className="space-y-px" aria-label={t("commonChannels")}>
      {channels.map((channel) => (
        <ChannelRow key={channel.id} channel={{ ...channel, groupId }} />
      ))}
    </ul>
  )
}
