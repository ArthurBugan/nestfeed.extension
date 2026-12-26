import {
  Check,
  CircleAlert,
  ExternalLink,
  FolderPlus,
  Loader2,
  Plus,
  X
} from "lucide-react"
import {
  forwardRef,
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent
} from "react"

import type { Channel } from "@/hooks/useQuery/useGroups"
import { cn } from "@/lib/utils"

import { ChannelAvatar } from "../channel-avatar"
import { useContentContext } from "../content-root"
import { GroupIcon } from "../group-icon"
import { DASHBOARD_GROUPS_URL } from "../lib/constants"
import { filterGroups, searchKey, type FlatGroup } from "../lib/group-tree"
import { iconColor } from "../lib/icons"
import type { ChannelInfo } from "../lib/youtube"
import { SearchField } from "../search-field"
import { t, tp, tParts } from "@/lib/i18n"

type Item =
  | { kind: "group"; group: FlatGroup }
  | { kind: "create"; name: string }

export interface QuickAddPanelProps {
  channel: ChannelInfo
  groups: FlatGroup[]
  memberships: Map<string, Channel>
  pending: ReadonlySet<string>
  isLoading: boolean
  isError: boolean
  isCreating: boolean
  /** The channel is still being looked up (e.g. from a video card). */
  isResolving?: boolean
  onRetry: () => void
  onToggle: (group: FlatGroup) => void
  /** Resolves true when the group was created. */
  onCreate: (name: string) => Promise<boolean>
  onClose: () => void
}

/**
 * Popover body: channel header, search-or-create field and a multi-select list
 * of groups. Focus stays in the search field; ↑/↓ move the highlighted row,
 * Enter toggles it (or creates the typed group), Esc closes (Radix).
 */
export function QuickAddPanel({
  channel,
  groups,
  memberships,
  pending,
  isLoading,
  isError,
  isCreating,
  isResolving = false,
  onRetry,
  onToggle,
  onCreate,
  onClose
}: QuickAddPanelProps) {
  const { dark } = useContentContext()
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)

  const canEdit = !!channel.channelId
  const searching = query.trim().length > 0

  const items = useMemo<Item[]>(() => {
    const matches = filterGroups(groups, query).map(
      (group): Item => ({ kind: "group", group })
    )
    const name = query.trim()
    const exists = groups.some((g) => searchKey(g.name) === searchKey(name))
    return name && !exists ? [...matches, { kind: "create", name }] : matches
  }, [groups, query])

  useEffect(() => setActive(0), [query])

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" })
  }, [active])

  const activate = (item: Item | undefined) => {
    if (!item || !canEdit) return
    if (item.kind === "group") onToggle(item.group)
    else onCreate(item.name).then((created) => created && setQuery(""))
  }

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const last = items.length - 1
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault()
        setActive((i) => (i >= last ? 0 : i + 1))
        break
      case "ArrowUp":
        event.preventDefault()
        setActive((i) => (i <= 0 ? last : i - 1))
        break
      case "Home":
        if (!query) {
          event.preventDefault()
          setActive(0)
        }
        break
      case "End":
        if (!query) {
          event.preventDefault()
          setActive(last)
        }
        break
      case "Enter":
        event.preventDefault()
        activate(items[active])
        break
    }
  }

  const memberCount = memberships.size
  const optionId = (index: number) => `${listId}-option-${index}`

  return (
    <div className="flex max-h-[min(520px,80vh)] flex-col">
      {/* Channel */}
      <div className="flex items-center gap-3 px-4 pt-4 pb-3">
        <ChannelAvatar
          src={channel.thumbnail}
          name={channel.channelName}
          className="size-9 border"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">
            {channel.channelName || t("quickAddThisChannel")}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {channel.handle || channel.channelId || t("quickAddSaveToGroups")}
          </p>
        </div>
        <button
          type="button"
          aria-label={t("commonClose")}
          onClick={onClose}
          className="-mt-1 -mr-1 grid size-7 shrink-0 place-items-center self-start rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
          <X className="size-4" />
        </button>
      </div>

      {!canEdit && isResolving ? (
        <div
          className="mx-4 mb-4 flex items-center gap-2 rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground"
          role="status">
          <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
          <p>{t("quickAddFinding")}</p>
        </div>
      ) : !canEdit ? (
        <div className="mx-4 mb-4 flex gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          <p>{t("quickAddDetectError")}</p>
        </div>
      ) : (
        <>
          <div className="px-4 pb-3">
            <SearchField
              ref={inputRef}
              autoFocus
              value={query}
              onValueChange={setQuery}
              onKeyDown={onInputKeyDown}
              placeholder={groups.length ? t("quickAddSearchPlaceholder") : t("quickAddNamePlaceholder")}
              aria-label={t("quickAddSearchLabel")}
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={items[active] ? optionId(active) : undefined}
            />
          </div>

          <div className="border-t" />

          {isLoading ? (
            <div className="space-y-1 p-2" role="status" aria-label={t("commonLoadingGroups")}>
              {[72, 56, 64].map((width) => (
                <div key={width} className="flex h-10 items-center gap-3 px-2">
                  <span className="size-4 animate-pulse rounded bg-muted" />
                  <span className="size-7 animate-pulse rounded-md bg-muted" />
                  <span
                    className="h-3 animate-pulse rounded-full bg-muted"
                    style={{ width: `${width}%` }}
                  />
                </div>
              ))}
            </div>
          ) : isError ? (
            <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
              <p className="text-sm font-medium">{t("commonGroupsLoadError")}</p>
              <button
                type="button"
                onClick={onRetry}
                className="rounded-md px-2 py-1 text-sm font-medium text-primary outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50">
                {t("commonTryAgain")}
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-8 text-center">
              <div className="mb-3 grid size-10 place-items-center rounded-lg border bg-card text-muted-foreground shadow-xs">
                <FolderPlus className="size-5" aria-hidden />
              </div>
              <p className="text-sm font-semibold">{t("commonNoGroupsYet")}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("quickAddFirstGroupHint")}
              </p>
            </div>
          ) : (
            <div
              ref={listRef}
              id={listId}
              role="listbox"
              aria-multiselectable="true"
              aria-label={t("commonGroups")}
              className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
              {items.map((item, index) =>
                item.kind === "group" ? (
                  <GroupOption
                    key={item.group.id}
                    id={optionId(index)}
                    index={index}
                    group={item.group}
                    indent={searching ? 0 : item.group.depth}
                    checked={memberships.has(item.group.id)}
                    busy={pending.has(item.group.id)}
                    active={index === active}
                    iconColor={iconColor(dark)}
                    onHover={() => setActive(index)}
                    onSelect={() => activate(item)}
                  />
                ) : (
                  <CreateOption
                    key="create"
                    id={optionId(index)}
                    index={index}
                    name={item.name}
                    busy={isCreating}
                    active={index === active}
                    onHover={() => setActive(index)}
                    onSelect={() => activate(item)}
                  />
                )
              )}
            </div>
          )}
        </>
      )}

      {/* Footer */}
      <div className="flex items-center justify-between gap-3 border-t bg-muted/40 px-4 py-2.5">
        <p className="truncate text-xs text-muted-foreground" aria-live="polite">
          {memberCount === 0 ? t("quickAddNotInAnyGroup") : tp("quickAddSavedIn", memberCount)}
        </p>
        <a
          href={DASHBOARD_GROUPS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 rounded-sm text-xs font-medium text-foreground/80 no-underline outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
          {t("commonManageGroups")}
          <ExternalLink className="size-3" aria-hidden />
        </a>
      </div>
    </div>
  )
}

interface OptionProps {
  id: string
  index: number
  active: boolean
  busy: boolean
  onHover: () => void
  onSelect: () => void
}

const optionClass = (active: boolean) =>
  cn(
    "flex h-10 w-full cursor-pointer items-center gap-3 rounded-md px-2 text-left text-sm outline-none select-none",
    active && "bg-accent"
  )

const GroupOption = forwardRef<
  HTMLDivElement,
  OptionProps & {
    group: FlatGroup
    indent: number
    checked: boolean
    iconColor: string
  }
>(({ id, index, active, busy, onHover, onSelect, group, indent, checked, iconColor }, ref) => (
  <div
    ref={ref}
    id={id}
    data-index={index}
    role="option"
    aria-selected={checked}
    aria-busy={busy || undefined}
    // Keep focus in the search field while clicking options.
    onMouseDown={(event) => event.preventDefault()}
    onMouseMove={onHover}
    onClick={onSelect}
    className={optionClass(active)}
    style={indent ? { paddingLeft: 8 + indent * 16 } : undefined}>
    <span
      aria-hidden
      className={cn(
        "grid size-4 shrink-0 place-items-center rounded-[4px] border transition-colors",
        checked
          ? "border-primary bg-primary text-primary-foreground"
          : "border-input bg-background"
      )}>
      {busy ? (
        <Loader2 className={cn("size-3 animate-spin", !checked && "text-muted-foreground")} />
      ) : (
        checked && <Check className="size-3" strokeWidth={3} />
      )}
    </span>
    <span className="grid size-7 shrink-0 place-items-center rounded-md border bg-background">
      <GroupIcon icon={group.icon} color={iconColor} />
    </span>
    <span className="min-w-0 flex-1 truncate">{group.name}</span>
    <span className="tabular-nums text-xs text-muted-foreground">
      {group.channelCount}
    </span>
  </div>
))
GroupOption.displayName = "GroupOption"

function CreateOption({
  id,
  index,
  active,
  busy,
  onHover,
  onSelect,
  name
}: OptionProps & { name: string }) {
  return (
    <div
      id={id}
      data-index={index}
      role="option"
      aria-selected={false}
      aria-busy={busy || undefined}
      onMouseDown={(event) => event.preventDefault()}
      onMouseMove={onHover}
      onClick={onSelect}
      className={optionClass(active)}>
      <span className="grid size-4 shrink-0 place-items-center" aria-hidden>
        {busy ? (
          <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
        ) : (
          <Plus className="size-4 text-primary" />
        )}
      </span>
      <span className="grid size-7 shrink-0 place-items-center rounded-md border border-dashed bg-background text-muted-foreground">
        <FolderPlus className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 truncate">
        {tParts("quickAddCreate", [<span className="font-medium">{name}</span>]).map((part, i) => (
          <Fragment key={i}>{part}</Fragment>
        ))}
      </span>
    </div>
  )
}
