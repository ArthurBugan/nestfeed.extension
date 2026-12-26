import {
  ArrowLeft,
  Bookmark,
  Clock,
  CornerDownLeft,
  ExternalLink,
  FolderPlus,
  LayoutDashboard,
  LogIn,
  PanelRight,
  Search
} from "lucide-react"
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject
} from "react"
import { createPortal } from "react-dom"

import { useGroups } from "@/hooks/useQuery/useGroups"
import { useUser } from "@/hooks/useQuery/useUser"
import { cn } from "@/lib/utils"

import { ADD_WEBSITE_SHORTCUT } from "../add-website/add-website"
import { useGroupsChangedRefresh } from "../channel-actions/quick-add-pill"
import { useResolvedChannel } from "../channel-actions/use-resolved-channel"
import { ChannelAvatar } from "../channel-avatar"
import { ContentRoot, useContentContext } from "../content-root"
import { GroupIcon } from "../group-icon"
import { openDashboard } from "../lib/constants"
import { OPEN_ADD_WEBSITE_EVENT } from "../lib/events"
import { buildGroupTree } from "../lib/group-tree"
import { iconColor } from "../lib/icons"
import { QuickAddPanel } from "../quick-add/quick-add-panel"
import { GROUPS_PARAMS, useQuickAdd } from "../quick-add/use-quick-add"
import { useToast } from "../toast"
import { fetchPaletteShortcut, onTogglePaletteMessage, requestSidePanel } from "./bridge"
import { highlightRuns } from "./fuzzy"
import {
  buildChannelItems,
  buildGroupItems,
  buildSections,
  flattenSections,
  primaryText,
  secondaryText,
  sectionJump,
  type ActionId,
  type ActionItem,
  type PaletteItem,
  type RankedItem
} from "./items"
import {
  createSequenceDetector,
  DEFAULT_SHORTCUT,
  formatShortcut,
  isPaletteShortcut,
  isTypingTarget,
  navAction,
  OPEN_PALETTE_EVENT
} from "./keys"
import { goToChannel, goToGroupFeed, openGroupOnNestfeed } from "./navigate"
import { readPageChannel, type PageChannel } from "./page-channel"
import { loadRecents, saveRecent } from "./recents"
import { t, tp, tParts } from "@/lib/i18n"

/** The deepest focused element, through open shadow roots. */
function deepActiveElement(): HTMLElement | null {
  let active: Element | null = document.activeElement
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
  return active instanceof HTMLElement ? active : null
}

/**
 * Listens for the palette shortcut and mounts the palette. Nothing is
 * rendered (no overlay root, no API request) until it is first opened; after
 * that the content root stays mounted so toasts outlive the palette and the
 * groups cache stays warm.
 */
export function CommandPaletteLauncher({ cssText }: { cssText: string }) {
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  /** null: commands API unavailable → in-page Alt+G fallback. */
  const [shortcut, setShortcut] = useState<string | null | undefined>(undefined)
  const returnFocus = useRef<HTMLElement | null>(null)
  const openRef = useRef(false)

  const setOpenState = useCallback((next: boolean) => {
    if (next === openRef.current) return
    openRef.current = next
    if (next) {
      returnFocus.current = deepActiveElement()
      setMounted(true)
    }
    setOpen(next)
  }, [])

  const toggle = useCallback(() => setOpenState(!openRef.current), [setOpenState])

  const close = useCallback(
    (restore = true) => {
      setOpenState(false)
      const target = returnFocus.current
      returnFocus.current = null
      if (restore && target?.isConnected) target.focus({ preventScroll: true })
    },
    [setOpenState]
  )

  useEffect(() => {
    let cancelled = false
    fetchPaletteShortcut().then((value) => !cancelled && setShortcut(value))
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => onTogglePaletteMessage(toggle), [toggle])

  useEffect(() => {
    const onOpen = () => setOpenState(true)
    document.addEventListener(OPEN_PALETTE_EVENT, onOpen)
    return () => document.removeEventListener(OPEN_PALETTE_EVENT, onOpen)
  }, [setOpenState])

  useEffect(() => {
    const sequence = createSequenceDetector()
    const onKeyDown = (event: KeyboardEvent) => {
      if (openRef.current) return
      if (shortcut === null && isPaletteShortcut(event)) {
        event.preventDefault()
        event.stopPropagation()
        toggle()
        return
      }
      if (sequence(event, isTypingTarget(event))) {
        event.preventDefault()
        event.stopPropagation()
        setOpenState(true)
      }
    }
    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [shortcut, toggle, setOpenState])

  if (!mounted) return null
  const label = formatShortcut(shortcut === null || shortcut === undefined ? DEFAULT_SHORTCUT : shortcut)

  return (
    <ContentRoot name="command-palette" cssText={cssText}>
      {open && <CommandPalette shortcutLabel={label} onClose={close} />}
    </ContentRoot>
  )
}

type Mode = { kind: "list" } | { kind: "quick-add"; page: PageChannel }

const ACTION_ICONS: Record<ActionId, typeof FolderPlus> = {
  "add-channel": FolderPlus,
  "save-page": Bookmark,
  "side-panel": PanelRight,
  "manage-groups": LayoutDashboard
}

function buildActions(page: PageChannel | null, signedIn: boolean): ActionItem[] {
  const actions: ActionItem[] = []
  if (page && signedIn) {
    const name = page.info.channelName || t("paletteThisChannel")
    actions.push({
      kind: "action",
      key: "action:add-channel",
      id: "add-channel",
      label: t("paletteAddChannel", name),
      keywords: t("paletteAddChannelKeywords")
    })
  }
  actions.push(
    {
      kind: "action",
      key: "action:save-page",
      id: "save-page",
      label: t("paletteSavePage"),
      keywords: t("paletteSavePageKeywords"),
      hint: ADD_WEBSITE_SHORTCUT
    },
    {
      kind: "action",
      key: "action:side-panel",
      id: "side-panel",
      label: t("paletteOpenSidePanel"),
      keywords: t("paletteOpenSidePanelKeywords")
    },
    {
      kind: "action",
      key: "action:manage-groups",
      id: "manage-groups",
      label: t("paletteManageGroups"),
      keywords: t("paletteManageGroupsKeywords")
    }
  )
  return actions
}

function CommandPalette({ shortcutLabel, onClose }: { shortcutLabel: string; onClose: (restoreFocus?: boolean) => void }) {
  const { overlay } = useContentContext()
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<Mode>({ kind: "list" })

  // Keys typed while focus is somewhere on the page (e.g. after clicking the
  // backdrop's edge) must not reach YouTube either: swallow them in the
  // capture phase and send focus back to the palette.
  useEffect(() => {
    const guard = (event: KeyboardEvent) => {
      const root = rootRef.current
      if (!root) return
      if (event.composedPath().includes(root)) return
      if (event.metaKey || event.ctrlKey) return // browser shortcuts (copy, tabs…)
      event.stopImmediatePropagation()
      if (event.type === "keydown") {
        if (event.key === "Escape") {
          event.preventDefault()
          onClose()
          return
        }
        event.preventDefault()
        ;(root.querySelector<HTMLElement>("input") ?? root).focus({ preventScroll: true })
      }
    }
    for (const type of ["keydown", "keyup", "keypress"]) window.addEventListener(type, guard, true)
    return () => {
      for (const type of ["keydown", "keyup", "keypress"]) window.removeEventListener(type, guard, true)
    }
  }, [onClose])

  if (!overlay) return null

  const stop = (event: ReactKeyboardEvent) => event.stopPropagation()

  return createPortal(
    <div
      ref={rootRef}
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]"
      onKeyDown={(event) => {
        event.stopPropagation()
        if (mode.kind === "quick-add") trapQuickAddKeys(event, rootRef.current, () => setMode({ kind: "list" }))
      }}
      onKeyUp={stop}
      onKeyPress={stop}>
      <div
        aria-hidden
        className="absolute inset-0 bg-black/40 backdrop-blur-[1px] animate-in fade-in-0"
        onMouseDown={(event) => {
          event.preventDefault()
          onClose()
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("paletteLabel")}
        className="relative flex max-h-[min(560px,76vh)] w-full max-w-[640px] flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-2xl outline-none animate-in fade-in-0 zoom-in-95">
        {mode.kind === "list" ? (
          <PaletteList
            inputRef={inputRef}
            shortcutLabel={shortcutLabel}
            onClose={onClose}
            onQuickAdd={(page) => setMode({ kind: "quick-add", page })}
          />
        ) : (
          <QuickAddView page={mode.page} onBack={() => setMode({ kind: "list" })} onClose={() => onClose()} />
        )}
      </div>
    </div>,
    overlay
  )
}

/** Esc goes back to the list; Tab stays inside the panel. */
function trapQuickAddKeys(event: ReactKeyboardEvent, root: HTMLElement | null, back: () => void) {
  if (event.key === "Escape") {
    event.preventDefault()
    back()
    return
  }
  if (event.key !== "Tab" || !root) return
  const focusables = Array.from(
    root.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')
  )
  if (!focusables.length) return
  const shadow = root.getRootNode() as ShadowRoot
  const current = shadow.activeElement
  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  if (event.shiftKey && current === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && current === last) {
    event.preventDefault()
    first.focus()
  }
}

function PaletteList({
  inputRef,
  shortcutLabel,
  onClose,
  onQuickAdd
}: {
  inputRef: RefObject<HTMLInputElement | null>
  shortcutLabel: string
  onClose: (restoreFocus?: boolean) => void
  onQuickAdd: (page: PageChannel) => void
}) {
  const { dark } = useContentContext()
  const { toast } = useToast()
  const listId = useId()
  const listRef = useRef<HTMLDivElement>(null)
  const { userData, loading: userLoading } = useUser()
  const signedIn = !!userData
  useGroupsChangedRefresh()
  const groupsQuery = useGroups(GROUPS_PARAMS)
  const [page] = useState(() => readPageChannel())
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const [recents, setRecents] = useState<string[]>([])

  useEffect(() => {
    let cancelled = false
    loadRecents().then((value) => !cancelled && setRecents(value))
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true })
  }, [inputRef])

  const tree = useMemo(() => (signedIn ? buildGroupTree(groupsQuery.data?.data) : []), [signedIn, groupsQuery.data?.data])
  const groupItems = useMemo(() => buildGroupItems(tree), [tree])
  const channelItems = useMemo(() => buildChannelItems(tree), [tree])
  const actions = useMemo(() => buildActions(page, signedIn), [page, signedIn])

  const sections = useMemo(
    () =>
      buildSections({
        query,
        groups: groupItems,
        channels: channelItems,
        actions,
        recents,
        limits: { groups: query.trim() ? 8 : 50 }
      }),
    [query, groupItems, channelItems, actions, recents]
  )
  const flat = useMemo(() => flattenSections(sections), [sections])

  useEffect(() => setActive(0), [query])
  useEffect(() => {
    if (active >= flat.length) setActive(Math.max(0, flat.length - 1))
  }, [active, flat.length])

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" })
  }, [active])

  const optionId = (index: number) => `${listId}-opt-${index}`

  const run = async (ranked: RankedItem | undefined, alt: boolean) => {
    if (!ranked) return
    const item = ranked.item
    void saveRecent(item.key).then(setRecents)
    if (item.kind === "group") {
      onClose()
      if (alt) openGroupOnNestfeed(item.id)
      else goToGroupFeed(item.id)
      return
    }
    if (item.kind === "channel") {
      onClose()
      goToChannel(item.href, { external: item.external, newTab: alt })
      return
    }
    switch (item.id) {
      case "add-channel":
        if (page) onQuickAdd(page)
        return
      case "save-page":
        onClose()
        // After focus has been restored, so the dialog returns focus there too.
        window.setTimeout(() => document.dispatchEvent(new CustomEvent(OPEN_ADD_WEBSITE_EVENT)), 0)
        return
      case "manage-groups":
        onClose()
        openDashboard()
        return
      case "side-panel": {
        const ok = await requestSidePanel()
        onClose()
        if (!ok)
          toast({
            variant: "info",
            title: t("paletteSidePanelToolbar"),
            description: t("paletteSidePanelToolbarDescription")
          })
        return
      }
    }
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    const action = navAction(event)
    if (!action) return
    const last = flat.length - 1
    switch (action) {
      case "next":
        event.preventDefault()
        setActive((i) => (i >= last ? 0 : i + 1))
        break
      case "prev":
        event.preventDefault()
        setActive((i) => (i <= 0 ? Math.max(0, last) : i - 1))
        break
      case "first":
        event.preventDefault()
        setActive(0)
        break
      case "last":
        event.preventDefault()
        setActive(Math.max(0, last))
        break
      case "nextSection":
      case "prevSection":
        event.preventDefault()
        setActive((i) => sectionJump(sections, i, action === "nextSection" ? 1 : -1))
        break
      case "activate":
      case "activateAlt":
        event.preventDefault()
        void run(flat[active], action === "activateAlt")
        break
      case "close":
        event.preventDefault()
        if (query) setQuery("")
        else onClose()
        break
    }
  }

  const loadingGroups = userLoading || (signedIn && groupsQuery.isPending)
  const activeItem = flat[active]?.item
  let index = -1

  return (
    <>
      <div className="flex items-center gap-3 border-b px-4">
        <Search aria-hidden className="size-[18px] shrink-0 text-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={t("paletteSearchLabel")}
          aria-expanded
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={flat[active] ? optionId(active) : undefined}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={signedIn ? t("paletteSearchPlaceholder") : t("paletteSearchActionsPlaceholder")}
          className="h-14 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
        />
        <Kbd>Esc</Kbd>
      </div>

      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={t("paletteResultsLabel")}
        className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        {!userLoading && !signedIn && (
          <div className="mx-1 mb-2 flex items-center justify-between gap-3 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm">
            <span className="text-muted-foreground">{t("paletteSignInHint")}</span>
            <button
              type="button"
              tabIndex={-1}
              onClick={() => {
                onClose()
                openDashboard()
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 font-medium text-primary hover:bg-accent">
              <LogIn className="size-4" aria-hidden /> {t("commonSignIn")}
            </button>
          </div>
        )}

        {sections.map((section) => {
          const headerId = `${listId}-${section.id}`
          return (
            <div key={section.id} role="group" aria-labelledby={headerId} className="mb-1 last:mb-0">
              <div
                id={headerId}
                role="presentation"
                className="flex items-center gap-1.5 px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                {section.id === "recent" && <Clock className="size-3" aria-hidden />}
                {section.label}
              </div>
              {section.items.map((ranked) => {
                index += 1
                const i = index
                return (
                  <Option
                    key={`${section.id}:${ranked.item.key}`}
                    id={optionId(i)}
                    index={i}
                    ranked={ranked}
                    active={i === active}
                    dark={dark}
                    onHover={() => setActive(i)}
                    onSelect={(alt) => void run(ranked, alt)}
                  />
                )
              })}
            </div>
          )
        })}

        {loadingGroups && <ListSkeleton />}

        {!loadingGroups && flat.length === 0 && (
          <p className="px-3 py-10 text-center text-sm text-muted-foreground" role="status">
            {t("paletteNoResults", query.trim())}
          </p>
        )}

        {signedIn && groupsQuery.isError && (
          <p className="px-3 py-3 text-center text-sm text-muted-foreground">
            {t("paletteGroupsLoadError")}{" "}
            <button type="button" tabIndex={-1} className="font-medium text-primary" onClick={() => groupsQuery.refetch()}>
              {t("commonTryAgain")}
            </button>
          </p>
        )}
      </div>

      <div className="sr-only" aria-live="polite">
        {loadingGroups ? t("commonLoading") : tp("paletteResults", flat.length)}
      </div>

      <div className="flex items-center gap-4 border-t bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> {t("paletteHintNavigate")}
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>
            <CornerDownLeft className="size-3" aria-hidden />
          </Kbd>
          {activeItem?.kind === "group" ? t("paletteHintOpenFeed") : t("paletteHintOpen")}
        </span>
        {activeItem && activeItem.kind !== "action" && (
          <span className="flex items-center gap-1.5">
            <Kbd>⇧↵</Kbd>
            {activeItem.kind === "group" ? t("paletteHintOpenOnNestfeed") : t("paletteHintNewTab")}
          </span>
        )}
        <span className="hidden items-center gap-1.5 sm:flex">
          <Kbd>Tab</Kbd> {t("paletteHintNextSection")}
        </span>
        <span className="ml-auto flex items-center gap-1.5" title={t("paletteChangeShortcutTitle")}>
          Nestfeed <Kbd>{shortcutLabel}</Kbd>
        </span>
      </div>
    </>
  )
}

function Option({
  id,
  index,
  ranked,
  active,
  dark,
  onHover,
  onSelect
}: {
  id: string
  index: number
  ranked: RankedItem
  active: boolean
  dark: boolean
  onHover: () => void
  onSelect: (alt: boolean) => void
}) {
  const { item } = ranked
  const secondary = secondaryText(item)
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      data-index={index}
      onMouseMove={active ? undefined : onHover}
      // Keep focus in the search box.
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => onSelect(event.shiftKey || event.metaKey || event.ctrlKey)}
      className={cn(
        "flex h-12 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm select-none",
        active ? "bg-accent text-accent-foreground" : "text-foreground"
      )}>
      <ItemIcon item={item} dark={dark} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
          <Highlighted text={primaryText(item)} indices={ranked.highlight} />
        </p>
        {secondary && (
          <p className="truncate text-xs text-muted-foreground">
            {item.kind === "channel" ? (
              tParts("paletteChannelIn", [
                <Highlighted text={secondary} indices={ranked.highlightSecondary} />
              ]).map((part, i) =>
                typeof part === "string" ? (
                  <span key={i} className="sr-only">
                    {part}
                  </span>
                ) : (
                  <Fragment key={i}>{part}</Fragment>
                )
              )
            ) : (
              <Highlighted text={secondary} indices={ranked.highlightSecondary} />
            )}
          </p>
        )}
      </div>
      <ItemMeta item={item} active={active} />
    </div>
  )
}

function ItemIcon({ item, dark }: { item: PaletteItem; dark: boolean }) {
  if (item.kind === "group")
    return (
      <span className="grid size-8 shrink-0 place-items-center rounded-md border bg-background">
        <GroupIcon icon={item.icon} color={iconColor(dark)} className="size-4" />
      </span>
    )
  if (item.kind === "channel") return <ChannelAvatar src={item.thumbnail} name={item.name} className="size-8" />
  const Icon = ACTION_ICONS[item.id]
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-md border bg-background text-muted-foreground">
      <Icon className="size-4" aria-hidden />
    </span>
  )
}

function ItemMeta({ item, active }: { item: PaletteItem; active: boolean }) {
  let text: ReactNode = null
  if (item.kind === "group") {
    text =
      item.subgroupCount > 0
        ? tp("paletteSubgroups", item.subgroupCount)
        : tp("channelsCount", item.channelCount)
  } else if (item.kind === "channel" && item.external) {
    text = <ExternalLink className="size-3.5" aria-label={t("commonOpensInNewTab")} />
  } else if (item.kind === "action" && item.hint) {
    text = <Kbd>{item.hint}</Kbd>
  }
  return (
    <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
      {text}
      {active && (
        <CornerDownLeft className="size-3.5 text-muted-foreground" aria-hidden />
      )}
    </span>
  )
}

function Highlighted({ text, indices }: { text: string; indices: readonly number[] }) {
  return (
    <>
      {highlightRuns(text, indices).map((run, i) =>
        run.match ? (
          <mark key={i} className="bg-transparent font-semibold text-primary">
            {run.text}
          </mark>
        ) : (
          <Fragment key={i}>{run.text}</Fragment>
        )
      )}
    </>
  )
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border bg-background px-1 font-sans text-[11px] font-medium text-muted-foreground">
      {children}
    </kbd>
  )
}

function ListSkeleton() {
  return (
    <div className="space-y-1 p-1" role="status" aria-label={t("commonLoadingGroups")}>
      {[64, 48, 56].map((width) => (
        <div key={width} className="flex h-12 items-center gap-3 px-3">
          <span className="size-8 animate-pulse rounded-md bg-muted" />
          <span className="h-3 animate-pulse rounded-full bg-muted" style={{ width: `${width}%` }} />
        </div>
      ))}
    </div>
  )
}

function QuickAddView({ page, onBack, onClose }: { page: PageChannel; onBack: () => void; onClose: () => void }) {
  useGroupsChangedRefresh()
  const channel = useResolvedChannel(page.info, page.videoId)
  const quickAdd = useQuickAdd(channel)
  return (
    <div className="flex min-h-0 flex-col">
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-1.5 self-start px-4 pt-3 pb-1 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground">
        <ArrowLeft className="size-3.5" aria-hidden /> {t("paletteBack")}{" "}
        <span className="sr-only">{t("paletteBackHint")}</span>
        <span className="ml-1">
          <Kbd>Esc</Kbd>
        </span>
      </button>
      <QuickAddPanel
        channel={channel}
        groups={quickAdd.groups}
        memberships={quickAdd.memberships}
        pending={quickAdd.pending}
        isLoading={quickAdd.isLoading}
        isError={quickAdd.isError}
        isCreating={quickAdd.isCreating}
        isResolving={channel.resolving && !channel.channelId}
        onRetry={() => quickAdd.retry()}
        onToggle={quickAdd.toggle}
        onCreate={quickAdd.createAndAdd}
        onClose={onClose}
      />
    </div>
  )
}
