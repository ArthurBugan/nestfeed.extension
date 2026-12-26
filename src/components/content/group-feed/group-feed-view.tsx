import { AlertCircle, ExternalLink, Inbox, LogIn, RotateCw, X } from "lucide-react"
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"

import { ChannelAvatar } from "../channel-avatar"
import { useContentContext } from "../content-root"
import { GroupIcon } from "../group-icon"
import { YOUTUBE_FONT, groupDashboardUrl, openDashboard } from "../lib/constants"
import { iconColor } from "../lib/icons"
import { Tooltip, TooltipProvider } from "../tooltip"
import { filterFeedVideos, type FeedChannel, type FeedFilter, type FeedKind } from "./feed-utils"
import { pageBackground, ytf } from "./feed-styles"
import { usePageCover } from "./page-cover"
import { useFeedLayout } from "./use-feed-layout"
import { useGroupFeed } from "./use-group-feed"
import { VideoCard, VideoCardSkeleton } from "./video-card"

const KINDS: Array<{ id: FeedKind; label: string }> = [
  { id: "all", label: "All" },
  { id: "videos", label: "Videos" },
  { id: "shorts", label: "Shorts" }
]

const isUnauthorized = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { status?: number }).status === 401

/** Deepest focused element, looking through shadow roots. */
function activeElement(): HTMLElement | null {
  let el = document.activeElement as HTMLElement | null
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement as HTMLElement
  return el
}

const isEditable = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))

/**
 * Full-width feed of a group's latest uploads, laid over YouTube's content
 * area (masthead and guide stay usable) and styled like a native feed page.
 */
export function GroupFeedView({ groupId, onClose }: { groupId: string; onClose: () => void }) {
  const { dark } = useContentContext()
  const rect = useFeedLayout(true)
  usePageCover(true)
  const feed = useGroupFeed(groupId)
  const [filter, setFilter] = useState<FeedFilter>({ kind: "all", channelKey: null })
  const headingId = useId()
  const rootRef = useRef<HTMLElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [now] = useState(() => Date.now())
  const locale = document.documentElement.lang || navigator.language || "en"

  // Focus moves into the view on open and back to where it was on close.
  useEffect(() => {
    const previous = activeElement()
    headingRef.current?.focus({ preventScroll: true })
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])

  // Esc closes, unless the user is typing in one of YouTube's fields.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return
      const inside = rootRef.current && event.composedPath().includes(rootRef.current)
      if (!inside && isEditable(event.target)) return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    document.addEventListener("keydown", onKeyDown, true)
    return () => document.removeEventListener("keydown", onKeyDown, true)
  }, [onClose])

  const channelsByKey = useMemo(
    () => new Map(feed.channels.map((channel) => [channel.key, channel])),
    [feed.channels]
  )
  const visible = useMemo(() => filterFeedVideos(feed.videos, filter), [feed.videos, filter])
  const hasShorts = feed.videos.some((video) => video.isShort)
  const total = feed.channels.length
  const loadingFeeds = total > 0 && feed.settled < total
  const showSkeleton = feed.isGroupLoading || (loadingFeeds && feed.videos.length === 0)

  let body: ReactNode
  if (feed.groupError) {
    body = isUnauthorized(feed.groupError) ? (
      <FeedMessage
        icon={<LogIn />}
        title="Sign in to Nestfeed"
        description="Your groups and their feeds appear here once you're signed in."
        action={<PillButton onClick={openDashboard}>Sign in</PillButton>}
      />
    ) : (
      <FeedMessage
        icon={<AlertCircle />}
        title="Couldn't load this group"
        description="Check your connection and try again."
        action={<PillButton onClick={feed.refetch}>Retry</PillButton>}
      />
    )
  } else if (showSkeleton) {
    body = (
      <FeedGrid label="Loading videos" busy>
        {Array.from({ length: 12 }, (_, i) => (
          <VideoCardSkeleton key={i} />
        ))}
      </FeedGrid>
    )
  } else if (total === 0) {
    body = (
      <FeedMessage
        icon={<Inbox />}
        title="No YouTube channels in this group yet"
        description="Add channels with the “Add to group” button under any video, or from Nestfeed."
        action={
          <PillLink href={groupDashboardUrl(groupId)}>
            Manage in Nestfeed <ExternalLink />
          </PillLink>
        }
      />
    )
  } else if (feed.videos.length === 0 && feed.failedChannels.length === total) {
    body = (
      <FeedMessage
        icon={<AlertCircle />}
        title="Couldn't load videos"
        description="YouTube didn't return any of this group's channel feeds."
        action={<PillButton onClick={feed.refetch}>Retry</PillButton>}
      />
    )
  } else if (visible.length === 0) {
    body = (
      <FeedMessage
        icon={<Inbox />}
        title={filter.kind === "shorts" ? "No Shorts here" : "No videos here"}
        description="Nothing recent matches these filters."
        action={
          <PillButton onClick={() => setFilter({ kind: "all", channelKey: null })}>
            Show everything
          </PillButton>
        }
      />
    )
  } else {
    body = (
      <FeedGrid label={`${visible.length} videos`}>
        {visible.map((video) => (
          <VideoCard
            key={video.videoId}
            video={video}
            channel={channelsByKey.get(video.channelKey)}
            now={now}
            locale={locale}
          />
        ))}
        {loadingFeeds &&
          Array.from({ length: 4 }, (_, i) => <VideoCardSkeleton key={`s${i}`} />)}
      </FeedGrid>
    )
  }

  return (
    <TooltipProvider delayDuration={400}>
      <section
        ref={rootRef}
        role="region"
        aria-labelledby={headingId}
        style={{ ...pageBackground(dark), top: rect.top, left: rect.left, fontFamily: YOUTUBE_FONT }}
        className={cn(
          "fixed right-0 bottom-0 overflow-y-auto overscroll-contain animate-in fade-in-0 duration-150",
          ytf.bg,
          ytf.text
        )}>
        <div className="mx-auto max-w-[2200px] px-6 pb-16">
          <FeedHeader
            headingId={headingId}
            headingRef={headingRef}
            name={feed.group?.name}
            icon={feed.group?.icon}
            dark={dark}
            channels={feed.channels}
            videoCount={feed.videos.length}
            refreshing={feed.isFetchingFeeds}
            onRefresh={feed.refetch}
            onClose={onClose}
            manageUrl={groupDashboardUrl(groupId)}
          />

          {total > 0 && !feed.groupError && (
            <div
              className={cn(
                "sticky top-0 z-10 -mx-6 flex flex-col gap-2 px-6 py-3",
                ytf.bg
              )}>
              <div
                role="toolbar"
                aria-label="Filter videos"
                className="flex items-center [scrollbar-width:none] gap-3 overflow-x-auto">
                {KINDS.filter((kind) => kind.id !== "shorts" || hasShorts || filter.kind === "shorts").map(
                  (kind) => (
                    <Chip
                      key={kind.id}
                      active={filter.kind === kind.id}
                      onClick={() => setFilter((prev) => ({ ...prev, kind: kind.id }))}>
                      {kind.label}
                    </Chip>
                  )
                )}
                {feed.channels.length > 1 && (
                  <>
                    <span aria-hidden className={cn("mx-1 h-6 w-px shrink-0 bg-(--nf-yt-divider)")} />
                    {feed.channels.map((channel) => (
                      <Chip
                        key={channel.key}
                        active={filter.channelKey === channel.key}
                        onClick={() =>
                          setFilter((prev) => ({
                            ...prev,
                            channelKey: prev.channelKey === channel.key ? null : channel.key
                          }))
                        }
                        className="pl-1.5">
                        <ChannelAvatar src={channel.thumbnail} name={channel.name} className="size-6 text-sm" />
                        <span className="max-w-[180px] truncate">{channel.name}</span>
                      </Chip>
                    ))}
                  </>
                )}
              </div>
              <FeedStatus
                loading={loadingFeeds}
                settled={feed.settled}
                total={total}
                failed={feed.failedChannels}
                onRetry={feed.refetch}
              />
            </div>
          )}

          <div className="pt-3">{body}</div>
        </div>
      </section>
    </TooltipProvider>
  )
}

function FeedHeader({
  headingId,
  headingRef,
  name,
  icon,
  dark,
  channels,
  videoCount,
  refreshing,
  onRefresh,
  onClose,
  manageUrl
}: {
  headingId: string
  headingRef: React.RefObject<HTMLHeadingElement | null>
  name?: string
  icon?: string
  dark: boolean
  channels: FeedChannel[]
  videoCount: number
  refreshing: boolean
  onRefresh: () => void
  onClose: () => void
  /** This group's page on nestfeed.app. */
  manageUrl: string
}) {
  const stack = channels.slice(0, 5)
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-4 pt-6 pb-3">
      <div className={cn("grid size-20 shrink-0 place-items-center rounded-2xl", ytf.surface)}>
        <GroupIcon icon={icon} color={iconColor(dark)} className="size-10" />
      </div>

      <div className="min-w-0 flex-1">
        <p className={cn("m-0 text-xs font-medium tracking-wide uppercase", ytf.textSecondary)}>
          Group feed · Nestfeed
        </p>
        <h2
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className="m-0 mt-1 truncate text-[28px] leading-9 font-bold outline-none">
          {name ?? <span className={cn("inline-block h-7 w-48 animate-pulse rounded-md align-middle", ytf.surface)} />}
        </h2>
        <div className={cn("mt-2 flex items-center gap-2 text-sm", ytf.textSecondary)}>
          {stack.length > 0 && (
            <span className="flex -space-x-2" aria-hidden>
              {stack.map((channel) => (
                <ChannelAvatar
                  key={channel.key}
                  src={channel.thumbnail}
                  name={channel.name}
                  className="size-6 text-xs ring-2 ring-(--nf-yt-bg)"
                />
              ))}
            </span>
          )}
          <span>
            {channels.length} {channels.length === 1 ? "channel" : "channels"}
            {videoCount > 0 && ` • ${videoCount} recent videos`}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Tooltip label="Refresh">
          <button
            type="button"
            aria-label="Refresh"
            onClick={onRefresh}
            className={cn(ytf.iconButton, ytf.focus)}>
            <RotateCw className={cn(refreshing && "animate-spin")} />
          </button>
        </Tooltip>
        <PillLink href={manageUrl}>
          Manage in Nestfeed <ExternalLink />
        </PillLink>
        <Tooltip label="Close (Esc)">
          <button
            type="button"
            aria-label="Close group feed"
            onClick={onClose}
            className={cn(ytf.iconButton, ytf.focus)}>
            <X />
          </button>
        </Tooltip>
      </div>
    </header>
  )
}

function FeedStatus({
  loading,
  settled,
  total,
  failed,
  onRetry
}: {
  loading: boolean
  settled: number
  total: number
  failed: FeedChannel[]
  onRetry: () => void
}) {
  if (!loading && failed.length === 0) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn("flex min-h-5 items-center gap-3 text-sm", ytf.textSecondary)}>
      {loading && (
        <>
          <span className="relative h-1 w-32 overflow-hidden rounded-full bg-(--nf-yt-hover)">
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-(--nf-yt-cta) transition-[width] duration-300"
              style={{ width: `${Math.round((settled / Math.max(total, 1)) * 100)}%` }}
            />
          </span>
          <span>
            Loading {settled} of {total} channels
          </span>
        </>
      )}
      {!loading && failed.length > 0 && (
        <>
          <AlertCircle className="size-4 shrink-0" />
          <span className="truncate">
            Couldn't load {failed.length === 1 ? failed[0].name : `${failed.length} channels`}
          </span>
          <button
            type="button"
            onClick={onRetry}
            className={cn("cursor-pointer rounded font-medium text-(--nf-yt-cta)", ytf.focus)}>
            Retry
          </button>
        </>
      )}
    </div>
  )
}

function FeedGrid({ label, busy, children }: { label: string; busy?: boolean; children: ReactNode }) {
  return (
    <div
      role={busy ? "status" : undefined}
      aria-label={busy ? label : undefined}
      aria-busy={busy || undefined}
      className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-x-4 gap-y-10">
      {children}
    </div>
  )
}

function FeedMessage({
  icon,
  title,
  description,
  action
}: {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-24 text-center">
      <div className={cn("grid size-16 place-items-center rounded-full [&_svg]:size-7", ytf.surface)}>
        {icon}
      </div>
      <h3 className="m-0 mt-5 text-xl font-semibold">{title}</h3>
      <p className={cn("m-0 mt-2 text-sm leading-5", ytf.textSecondary)}>{description}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}

function Chip({
  active,
  onClick,
  className,
  children
}: {
  active: boolean
  onClick: () => void
  className?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(ytf.chip, active ? ytf.chipActive : ytf.chipIdle, ytf.focus, className)}>
      {children}
    </button>
  )
}

const pill =
  "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-medium transition-colors [&_svg]:size-4"

function PillButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cn(pill, ytf.chipIdle, ytf.focus)}>
      {children}
    </button>
  )
}

function PillLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(pill, ytf.chipIdle, ytf.focus)}>
      {children}
    </a>
  )
}
