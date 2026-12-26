import { memo } from "react"

import { cn } from "@/lib/utils"

import { ChannelAvatar } from "../channel-avatar"
import type { FeedChannel } from "./feed-utils"
import { formatRelativeTime, formatViewCount } from "./feed-utils"
import { ytf } from "./feed-styles"
import { navigateOnYouTube } from "./navigate"
import type { FeedVideo } from "./rss"

/** A video in the group feed, laid out like a YouTube rich-grid item. */
export const VideoCard = memo(function VideoCard({
  video,
  channel,
  now,
  locale
}: {
  video: FeedVideo
  channel?: FeedChannel
  now: number
  locale: string
}) {
  const onClick = (event: React.MouseEvent<HTMLAnchorElement>) =>
    navigateOnYouTube(event, video.path, video.videoId, video.isShort)
  const channelHref = `/channel/${video.channelId}`
  const channelName = video.channelName || channel?.name || ""
  const meta = [formatViewCount(video.views, locale), formatRelativeTime(video.published, now, locale)]
    .filter(Boolean)
    .join(" • ")

  return (
    <article className="group/card flex min-w-0 flex-col">
      <a
        href={video.path}
        onClick={onClick}
        tabIndex={-1}
        aria-hidden
        className="relative block aspect-video overflow-hidden rounded-xl bg-(--nf-yt-hover)">
        <img
          src={video.thumbnail}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          className="size-full object-cover transition-transform duration-300 group-hover/card:scale-[1.03]"
        />
        {video.isShort && (
          <span className="absolute right-2 bottom-2 rounded bg-black/80 px-1.5 py-0.5 text-xs font-medium tracking-wide text-white uppercase">
            Shorts
          </span>
        )}
      </a>

      <div className="mt-3 flex gap-3">
        <a href={channelHref} tabIndex={-1} aria-hidden className="shrink-0">
          <ChannelAvatar src={channel?.thumbnail} name={channelName} className="size-9 text-base" />
        </a>
        <div className="min-w-0 flex-1">
          <h3 className="m-0">
            <a
              href={video.path}
              onClick={onClick}
              title={video.title}
              className={cn(
                "line-clamp-2 rounded text-base leading-[22px] font-medium break-words",
                ytf.text,
                ytf.focus
              )}>
              {video.title}
            </a>
          </h3>
          {channelName && (
            <a
              href={channelHref}
              className={cn(
                "mt-1 block truncate rounded text-sm hover:text-(--nf-yt-text)",
                ytf.textSecondary,
                ytf.focus
              )}>
              {channelName}
            </a>
          )}
          {meta && <p className={cn("m-0 truncate text-sm", ytf.textSecondary)}>{meta}</p>}
        </div>
      </div>
    </article>
  )
})

export function VideoCardSkeleton() {
  return (
    <div aria-hidden className="flex flex-col">
      <div className={cn("aspect-video animate-pulse rounded-xl", ytf.surface)} />
      <div className="mt-3 flex gap-3">
        <div className={cn("size-9 shrink-0 animate-pulse rounded-full", ytf.surface)} />
        <div className="flex-1 space-y-2 pt-0.5">
          <div className={cn("h-4 w-[90%] animate-pulse rounded", ytf.surface)} />
          <div className={cn("h-4 w-[60%] animate-pulse rounded", ytf.surface)} />
          <div className={cn("h-3.5 w-[40%] animate-pulse rounded", ytf.surface)} />
        </div>
      </div>
    </div>
  )
}
