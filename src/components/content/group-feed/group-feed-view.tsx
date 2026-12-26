import { AlertCircle, ArrowUpRight, Check, EyeOff, ExternalLink, Inbox, LogIn, Play, RotateCw, X } from "lucide-react"
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"

import { ChannelAvatar } from "../channel-avatar"
import { useContentContext } from "../content-root"
import { GroupIcon } from "../group-icon"
import { YOUTUBE_FONT, groupDashboardUrl, openDashboard } from "../lib/constants"
import { iconColor } from "../lib/icons"
import { Tooltip, TooltipProvider } from "../tooltip"
import {
  buildPlayAllUrl,
  channelPath,
  filterFeedVideos,
  type FeedChannel,
  type FeedFilter,
  type FeedKind
} from "./feed-utils"
import { FeedLinks } from "./feed-links"
import { pageBackground, ytf } from "./feed-styles"
import { navigateToChannel } from "./navigate"
import { usePageCover } from "./page-cover"
import { isNewSince } from "./seen"
import { useGroupPrefs, useLastVisit, useWatched } from "./use-feed-state"
import { useFeedLayout } from "./use-feed-layout"
import { useGroupFeed } from "./use-group-feed"
import { VideoCard, VideoCardSkeleton } from "./video-card"
import { isWatched, progressOf } from "./watched"
import { formatNumber, t, tp, uiLocale, type MessageKey } from "@/lib/i18n"

const KINDS: Array<{ id: FeedKind; label: MessageKey }> = [
  { id: "all", label: "feedKindAll" },
  { id: "videos", label: "feedKindVideos" },
  { id: "shorts", label: "feedKindShorts" }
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
  const groupPrefs = useGroupPrefs(groupId)
  const [hideWatched, setHideWatched] = useState(false)
  const watched = useWatched()
  const headingId = useId()
  const rootRef = useRef<HTMLElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [now] = useState(() => Date.now())
  const locale = uiLocale()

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

  // Restore this group's remembered chips once, when they load.
  const restored = useRef(false)
  useEffect(() => {
    if (!groupPrefs.loaded || restored.current) return
    restored.current = true
    const { kind = "all", hideWatched = false } = groupPrefs.prefs
    setFilter((prev) => ({ ...prev, kind }))
    setHideWatched(hideWatched)
  }, [groupPrefs.loaded, groupPrefs.prefs])

  const setKind = (kind: FeedKind) => {
    setFilter((prev) => ({ ...prev, kind }))
    groupPrefs.update({ kind })
  }
  const toggleHideWatched = () => {
    setHideWatched(!hideWatched)
    groupPrefs.update({ hideWatched: !hideWatched })
  }

  const channelsByKey = useMemo(
    () => new Map(feed.channels.map((channel) => [channel.key, channel])),
    [feed.channels]
  )
  const visible = useMemo(() => {
    const filtered = filterFeedVideos(feed.videos, filter)
    return hideWatched ? filtered.filter((video) => !isWatched(watched, video.videoId)) : filtered
  }, [feed.videos, filter, hideWatched, watched])
  const hasShorts = feed.videos.some((video) => video.isShort)
  const total = feed.channels.length
  const loadingFeeds = total > 0 && feed.settled < total
  const showSkeleton = feed.isGroupLoading || (loadingFeeds && feed.videos.length === 0)
  const visit = useLastVisit(groupId, feed.fetchedAt, total > 0 && !loadingFeeds)
  const newCount = useMemo(
    () => feed.videos.filter((video) => isNewSince(video.published, visit.since)).length,
    [feed.videos, visit.since]
  )
  const anyWatched = feed.videos.some((video) => isWatched(watched, video.videoId))
  const playAllUrl = buildPlayAllUrl(visible.map((video) => video.videoId))

  let body: ReactNode
  if (feed.groupError) {
    body = isUnauthorized(feed.groupError) ? (
      <FeedMessage
        icon={<LogIn />}
        title={t("commonSignInToNestfeed")}
        description={t("feedSignInDescription")}
        action={<PillButton onClick={openDashboard}>{t("commonSignIn")}</PillButton>}
      />
    ) : (
      <FeedMessage
        icon={<AlertCircle />}
        title={t("feedGroupLoadError")}
        description={t("commonCheckConnection")}
        action={<PillButton onClick={feed.refetch}>{t("commonRetry")}</PillButton>}
      />
    )
  } else if (showSkeleton) {
    body = (
      <FeedGrid label={t("feedLoadingVideos")} busy>
        {Array.from({ length: 12 }, (_, i) => (
          <VideoCardSkeleton key={i} />
        ))}
      </FeedGrid>
    )
  } else if (total === 0 && feed.links.length > 0) {
    // Links only: the links section above is the whole page.
    body = null
  } else if (total === 0) {
    body = (
      <FeedMessage
        icon={<Inbox />}
        title={t("feedNoChannels")}
        description={t("feedNoChannelsDescription")}
        action={
          <PillLink href={groupDashboardUrl(groupId)}>
            {t("feedManageInNestfeed")} <ExternalLink />
          </PillLink>
        }
      />
    )
  } else if (feed.videos.length === 0 && feed.failedChannels.length === total) {
    body = (
      <FeedMessage
        icon={<AlertCircle />}
        title={t("feedVideosLoadError")}
        description={t("feedVideosLoadErrorDescription")}
        action={<PillButton onClick={feed.refetch}>{t("commonRetry")}</PillButton>}
      />
    )
  } else if (visible.length === 0) {
    body = (
      <FeedMessage
        icon={<Inbox />}
        title={filter.kind === "shorts" ? t("feedNoShorts") : t("feedNoVideos")}
        description={hideWatched ? t("feedAllWatched") : t("feedNothingMatches")}
        action={
          <PillButton
            onClick={() => {
              setFilter({ kind: "all", channelKey: null })
              if (hideWatched) setHideWatched(false)
            }}>
            {t("feedShowEverything")}
          </PillButton>
        }
      />
    )
  } else {
    body = (
      <FeedGrid label={tp("videosCount", visible.length)}>
        {visible.map((video) => (
          <VideoCard
            key={video.videoId}
            video={video}
            channel={channelsByKey.get(video.channelKey)}
            now={now}
            locale={locale}
            isNew={isNewSince(video.published, visit.since)}
            progress={progressOf(watched, video.videoId)}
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
            linkCount={feed.links.length}
            videoCount={feed.videos.length}
            refreshing={feed.isFetchingFeeds}
            onRefresh={feed.refetch}
            onClose={onClose}
            manageUrl={groupDashboardUrl(groupId)}
            playAllUrl={playAllUrl}
            playAllCount={Math.min(visible.length, 50)}
          />

          {!feed.groupError && (
            <FeedLinks
              links={feed.links}
              className={cn("pt-3", total > 0 ? cn("mb-2 border-b border-solid pb-6", ytf.border) : "pb-3")}
            />
          )}

          {total > 0 && !feed.groupError && (
            <div
              className={cn(
                "sticky top-0 z-10 -mx-6 flex flex-col gap-2 px-6 py-3",
                ytf.bg
              )}>
              <div
                role="toolbar"
                aria-label={t("feedFilterVideos")}
                className="flex items-center [scrollbar-width:none] gap-3 overflow-x-auto">
                {KINDS.filter((kind) => kind.id !== "shorts" || hasShorts || filter.kind === "shorts").map(
                  (kind) => (
                    <Chip
                      key={kind.id}
                      active={filter.kind === kind.id}
                      onClick={() => setKind(kind.id)}
                      title={kind.id === "videos" ? t("feedHideShortsTitle") : undefined}>
                      {t(kind.label)}
                    </Chip>
                  )
                )}
                {(anyWatched || hideWatched) && (
                  <Chip active={hideWatched} onClick={toggleHideWatched} className="pl-2.5">
                    {hideWatched ? <Check className="size-4" /> : <EyeOff className="size-4" />}
                    {t("feedHideWatched")}
                  </Chip>
                )}
                {feed.channels.length > 1 && (
                  <>
                    <span aria-hidden className={cn("mx-1 h-6 w-px shrink-0 bg-(--nf-yt-divider)")} />
                    {feed.channels.map((channel) => (
                      <ChannelChip
                        key={channel.key}
                        channel={channel}
                        active={filter.channelKey === channel.key}
                        onToggle={() =>
                          setFilter((prev) => ({
                            ...prev,
                            channelKey: prev.channelKey === channel.key ? null : channel.key
                          }))
                        }
                      />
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
              {newCount > 0 && (
                <div className={cn("flex min-h-5 items-center gap-2 text-sm", ytf.textSecondary)}>
                  <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-(--nf-yt-cta)" />
                  <span>{tp("feedNewSinceVisit", newCount)}</span>
                  <span aria-hidden>•</span>
                  <button
                    type="button"
                    onClick={visit.markAllSeen}
                    className={cn("cursor-pointer rounded font-medium text-(--nf-yt-cta)", ytf.focus)}>
                    {t("feedMarkAllSeen")}
                  </button>
                </div>
              )}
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
  linkCount,
  videoCount,
  refreshing,
  onRefresh,
  onClose,
  manageUrl,
  playAllUrl,
  playAllCount
}: {
  headingId: string
  headingRef: React.RefObject<HTMLHeadingElement | null>
  name?: string
  icon?: string
  dark: boolean
  channels: FeedChannel[]
  /** Saved links (non-YouTube entries), counted next to the channels. */
  linkCount: number
  videoCount: number
  refreshing: boolean
  onRefresh: () => void
  onClose: () => void
  /** This group's page on nestfeed.app. */
  manageUrl: string
  /** watch_videos queue of the videos currently shown (null when none). */
  playAllUrl: string | null
  playAllCount: number
}) {
  const stack = channels.slice(0, 5)
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-4 pt-6 pb-3">
      <div className={cn("grid size-20 shrink-0 place-items-center rounded-2xl", ytf.surface)}>
        <GroupIcon icon={icon} color={iconColor(dark)} className="size-10" />
      </div>

      <div className="min-w-0 flex-1">
        <p className={cn("m-0 text-xs font-medium tracking-wide uppercase", ytf.textSecondary)}>
          {t("feedEyebrow")}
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
            <span className="flex -space-x-2">
              {stack.map((channel) => {
                const path = channelPath(channel)
                return (
                  <Tooltip key={channel.key} label={channel.name}>
                    <a
                      href={path}
                      aria-label={t("feedOpenChannel", channel.name)}
                      onClick={(event) => navigateToChannel(event, path, channel.ucId)}
                      className={cn("relative rounded-full transition-transform hover:z-10 hover:scale-110 focus-visible:z-10", ytf.focus)}>
                      <ChannelAvatar
                        src={channel.thumbnail}
                        name={channel.name}
                        className="size-6 text-xs ring-2 ring-(--nf-yt-bg)"
                      />
                    </a>
                  </Tooltip>
                )
              })}
            </span>
          )}
          <span>
            {[
              channels.length > 0 || linkCount === 0 ? tp("channelsCount", channels.length) : null,
              linkCount > 0 ? tp("linksCount", linkCount) : null
            ]
              .filter(Boolean)
              .join(" • ")}
            {videoCount > 0 && ` • ${tp("feedRecentVideos", videoCount)}`}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {playAllUrl && (
          <a
            href={playAllUrl}
            title={tp("feedPlayAllTitle", playAllCount)}
            className={cn(pill, "bg-(--nf-yt-text) text-(--nf-yt-bg) hover:opacity-90", ytf.focus)}>
            <Play className="fill-current" /> {t("feedPlayAll")}
          </a>
        )}
        <Tooltip label={t("feedRefresh")}>
          <button
            type="button"
            aria-label={t("feedRefresh")}
            onClick={onRefresh}
            className={cn(ytf.iconButton, ytf.focus)}>
            <RotateCw className={cn(refreshing && "animate-spin")} />
          </button>
        </Tooltip>
        <PillLink href={manageUrl}>
          {t("feedManageInNestfeed")} <ExternalLink />
        </PillLink>
        <Tooltip label={t("feedCloseTooltip")}>
          <button
            type="button"
            aria-label={t("feedClose")}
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
          <span>{tp("feedLoadingProgress", total, [formatNumber(settled)])}</span>
        </>
      )}
      {!loading && failed.length > 0 && (
        <>
          <AlertCircle className="size-4 shrink-0" />
          <span className="truncate">
            {failed.length === 1
              ? t("feedChannelLoadError", failed[0].name)
              : tp("feedChannelsLoadError", failed.length)}
          </span>
          <button
            type="button"
            onClick={onRetry}
            className={cn("cursor-pointer rounded font-medium text-(--nf-yt-cta)", ytf.focus)}>
            {t("commonRetry")}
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
  title,
  children
}: {
  active: boolean
  onClick: () => void
  className?: string
  title?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      title={title}
      onClick={onClick}
      className={cn(ytf.chip, active ? ytf.chipActive : ytf.chipIdle, ytf.focus, className)}>
      {children}
    </button>
  )
}

/**
 * A channel filter chip with an "open channel" link on its end: the chip
 * toggles the filter, the arrow (shown on hover/focus) goes to the channel.
 * Two sibling controls in one pill, so both stay keyboard reachable.
 */
function ChannelChip({
  channel,
  active,
  onToggle
}: {
  channel: FeedChannel
  active: boolean
  onToggle: () => void
}) {
  const path = channelPath(channel)
  return (
    <span
      className={cn(
        "group/chip inline-flex h-8 shrink-0 items-center rounded-lg transition-colors",
        active ? ytf.chipActive : ytf.chipIdle
      )}>
      <button
        type="button"
        aria-pressed={active}
        onClick={onToggle}
        className={cn(
          "inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg pr-1 pl-1.5 text-sm font-medium whitespace-nowrap select-none",
          ytf.focus
        )}>
        <ChannelAvatar src={channel.thumbnail} name={channel.name} className="size-6 text-sm" />
        <span className="max-w-[180px] truncate">{channel.name}</span>
      </button>
      <a
        href={path}
        aria-label={t("feedOpenChannel", channel.name)}
        title={t("feedOpenChannel", channel.name)}
        onClick={(event) => navigateToChannel(event, path, channel.ucId)}
        className={cn(
          "mr-1 grid size-6 place-items-center rounded-full opacity-0 transition-opacity group-hover/chip:opacity-100 focus-visible:opacity-100 hover:bg-(--nf-yt-active) [&_svg]:size-4",
          ytf.focus
        )}>
        <ArrowUpRight aria-hidden />
      </a>
    </span>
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
