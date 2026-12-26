import { Copy, Ellipsis, ExternalLink, Globe, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import { cn, getChannelUrl } from "@/lib/utils"

import { useTreeDnd } from "../dnd/tree-dnd"
import { ChannelMoveItems } from "./move-menu-items"
import { usePanelActions } from "./panel-actions"
import { t, type MessageKey } from "@/lib/i18n"

export interface ChannelRowData {
  id: string
  name: string
  url?: string
  thumbnail?: string
  contentType?: string
  groupId?: string
  groupName?: string
  /** YouTube "UC…" id or handle (used to spot duplicates when moving). */
  channelId?: string
}

const TYPE_LABEL: Record<string, MessageKey> = {
  youtube: "channelTypeYoutube",
  anime: "channelTypeAnime",
  website: "channelTypeWebsite"
}

/** A channel/page inside a group: opens in a new tab, with a small menu. */
export function ChannelRow({
  channel,
  showGroup = false,
  className
}: {
  channel: ChannelRowData
  showGroup?: boolean
  className?: string
}) {
  const { removeChannel } = usePanelActions()
  const href = getChannelUrl(channel.contentType, channel.url)
  const typeKey = channel.contentType ? TYPE_LABEL[channel.contentType] : undefined
  const typeLabel = typeKey ? t(typeKey) : ""
  const subtitle = showGroup ? channel.groupName : undefined
  const dnd = useTreeDnd()
  const record = {
    id: channel.id,
    name: channel.name,
    channelId: channel.channelId,
    url: channel.url,
    thumbnail: channel.thumbnail,
    contentType: channel.contentType
  }
  const movable = !!dnd && !!channel.groupId && !showGroup
  const fromGroup = movable
    ? {
        id: channel.groupId,
        name: dnd.groups.find((g) => String(g.id) === channel.groupId)?.name ?? t("commonGroupFallback")
      }
    : null

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(href)
      toast.success(t("channelLinkCopied"))
    } catch {
      toast.error(t("channelCopyLinkError"))
    }
  }

  return (
    <li
      className={cn(
        "group/channel relative flex items-center",
        dnd?.item?.kind === "channel" && dnd.item.record.id === channel.id && "opacity-40",
        className
      )}>
      <a
        {...(fromGroup ? dnd.channelDragProps(record, fromGroup) : {})}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        title={channel.name}
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 py-1.5 pr-9 text-sm text-muted-foreground outline-none transition-colors hover:bg-accent/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
        <Avatar className="size-5 ring-1 ring-border">
          <AvatarImage
            src={channel.thumbnail}
            alt=""
            className="object-cover"
          />
          <AvatarFallback className="bg-muted text-muted-foreground">
            <Globe className="size-3" aria-hidden="true" />
          </AvatarFallback>
        </Avatar>
        <span className="min-w-0 flex-1">
          <span className="block truncate">{channel.name}</span>
          {subtitle && (
            <span className="block truncate text-xs text-muted-foreground/80">
              {subtitle}
            </span>
          )}
        </span>
        <span className="sr-only">
          {typeLabel ? t("channelOpensInNewTabTyped", typeLabel) : t("channelOpensInNewTab")}
        </span>
      </a>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t("channelMoreActions", channel.name)}
            className="absolute right-1 text-muted-foreground opacity-0 transition-opacity group-hover/channel:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100">
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem asChild>
            <a href={href} target="_blank" rel="noopener noreferrer">
              <ExternalLink />
              {t("channelOpenInNewTab")}
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={copyLink}>
            <Copy />
            {t("channelCopyLink")}
          </DropdownMenuItem>
          {movable && (
            <>
              <DropdownMenuSeparator />
              <ChannelMoveItems channel={record} groupId={channel.groupId} />
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() =>
              removeChannel({
                id: channel.id,
                name: channel.name,
                groupId: channel.groupId
              })
            }>
            <Trash2 />
            {t("channelRemoveFromGroup")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}
