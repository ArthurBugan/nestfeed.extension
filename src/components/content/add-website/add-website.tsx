import { useQueryClient } from "@tanstack/react-query"
import { Check, FolderPlus, Globe, Loader2, LogIn } from "lucide-react"
import { useEffect, useMemo, useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { createChannel } from "@/hooks/useQuery/useChannels"
import { useGroups } from "@/hooks/useQuery/useGroups"
import { useUser } from "@/hooks/useQuery/useUser"
import { cn } from "@/lib/utils"

import { ContentRoot, useContentContext } from "../content-root"
import { ContentDialog } from "../dialog"
import { GroupIcon } from "../group-icon"
import { GROUPS_LIMIT, openDashboard } from "../lib/constants"
import { notifyGroupsChanged, OPEN_ADD_WEBSITE_EVENT } from "../lib/events"
import { buildGroupTree, filterGroups, flattenGroupTree } from "../lib/group-tree"
import { iconColor } from "../lib/icons"
import { SearchField } from "../search-field"
import { useToast } from "../toast"
import { t } from "@/lib/i18n"

const isMac = /mac|iphone|ipad/i.test(navigator.userAgent)
export const ADD_WEBSITE_SHORTCUT = isMac ? "⌘⇧1" : "Ctrl+Shift+1"

const isShortcut = (event: KeyboardEvent) =>
  (event.metaKey || event.ctrlKey) &&
  event.shiftKey &&
  !event.altKey &&
  event.code === "Digit1"

/**
 * Saves the current page as a "website" entry in a group. Opened with
 * ⌘/Ctrl+Shift+1 (the shortcut the old modal advertised but never listened
 * for) or by dispatching `nestfeed:open-add-website` on document.
 *
 * Nothing (no overlay root, no API request) is created until it is opened,
 * because this script runs on every YouTube and nestfeed.app page.
 */
export function AddWebsiteLauncher({ cssText }: { cssText: string }) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isShortcut(event)) return
      event.preventDefault()
      event.stopPropagation()
      setOpen((current) => !current)
    }
    const onOpen = () => setOpen(true)
    window.addEventListener("keydown", onKeyDown, true)
    document.addEventListener(OPEN_ADD_WEBSITE_EVENT, onOpen)
    return () => {
      window.removeEventListener("keydown", onKeyDown, true)
      document.removeEventListener(OPEN_ADD_WEBSITE_EVENT, onOpen)
    }
  }, [])

  if (!open) return null

  return (
    <ContentRoot name="add-website" cssText={cssText}>
      <ContentDialog
        open
        onOpenChange={setOpen}
        title={
          <span className="flex items-center justify-between gap-3">
            {t("websiteTitle")}
            <kbd className="rounded border bg-muted px-1.5 py-0.5 font-sans text-[11px] font-medium text-muted-foreground">
              {ADD_WEBSITE_SHORTCUT}
            </kbd>
          </span>
        }
        description={t("websiteDescription")}>
        <AddWebsiteBody onDone={() => setOpen(false)} />
      </ContentDialog>
    </ContentRoot>
  )
}

function readPage() {
  const icon = document.querySelector<HTMLLinkElement>(
    'link[rel~="icon"], link[rel="shortcut icon"]'
  )
  return {
    url: window.location.href,
    title: document.title || "Untitled",
    host: window.location.hostname.replace(/^www\./, ""),
    favicon: icon?.href || ""
  }
}

function AddWebsiteBody({ onDone }: { onDone: () => void }) {
  const { dark } = useContentContext()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const { userData, loading: isLoadingUser } = useUser()
  const groupsQuery = useGroups({ limit: GROUPS_LIMIT })
  const [page] = useState(readPage)
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [savedTo, setSavedTo] = useState<string | null>(null)
  const [faviconFailed, setFaviconFailed] = useState(false)

  const groups = useMemo(
    () => flattenGroupTree(buildGroupTree(groupsQuery.data?.data)),
    [groupsQuery.data?.data]
  )
  const visible = filterGroups(groups, query)
  const selectedGroup = groups.find((g) => g.id === selected)

  useEffect(() => {
    if (!savedTo) return
    const timer = window.setTimeout(onDone, 1200)
    return () => window.clearTimeout(timer)
  }, [savedTo, onDone])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedGroup || submitting) return
    setSubmitting(true)
    try {
      await createChannel({
        name: page.title,
        channelId: page.url,
        url: page.url,
        contentType: "website",
        groupId: selectedGroup.id
      })
      queryClient.invalidateQueries({ queryKey: ["groups"] })
      notifyGroupsChanged()
      setSavedTo(selectedGroup.name)
    } catch (error) {
      toast({
        variant: "error",
        title: t("websiteSaveError"),
        description:
          (error as { message?: string } | null)?.message || t("commonPleaseTryAgain")
      })
    } finally {
      setSubmitting(false)
    }
  }

  if (savedTo) {
    return (
      <div role="status" className="flex flex-col items-center px-5 pt-2 pb-8 text-center">
        <div className="mb-3 grid size-12 place-items-center rounded-full bg-primary/15 text-primary animate-in zoom-in-95">
          <Check className="size-6" strokeWidth={2.5} aria-hidden />
        </div>
        <p className="text-sm font-semibold">{t("websiteSavedTo", savedTo)}</p>
      </div>
    )
  }

  if (isLoadingUser) {
    return <ListSkeleton />
  }

  if (!userData) {
    return (
      <div className="px-5 pb-5">
        <Button className="w-full" onClick={openDashboard} data-autofocus>
          <LogIn /> {t("commonSignInToNestfeed")}
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={submit}>
      <div className="px-5 pb-4">
        <div className="flex items-center gap-3 rounded-lg border bg-muted/40 p-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-md border bg-background">
            {page.favicon && !faviconFailed ? (
              <img
                src={page.favicon}
                alt=""
                className="size-4"
                onError={() => setFaviconFailed(true)}
              />
            ) : (
              <Globe className="size-4 text-muted-foreground" aria-hidden />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{page.title}</p>
            <p className="truncate text-xs text-muted-foreground">{page.host}</p>
          </div>
        </div>
      </div>

      <fieldset className="border-t">
        <legend className="sr-only">{t("commonGroup")}</legend>
        {groups.length > 6 && (
          <div className="px-5 pt-3">
            <SearchField
              value={query}
              onValueChange={setQuery}
              placeholder={t("commonSearchGroupsPlaceholder")}
              aria-label={t("commonSearchGroups")}
              data-autofocus
            />
          </div>
        )}

        {groupsQuery.isPending ? (
          <ListSkeleton />
        ) : groupsQuery.isError ? (
          <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
            <p className="text-sm font-medium">{t("commonGroupsLoadError")}</p>
            <Button type="button" variant="ghost" size="sm" onClick={() => groupsQuery.refetch()}>
              {t("commonTryAgain")}
            </Button>
          </div>
        ) : groups.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-8 text-center">
            <div className="mb-3 grid size-10 place-items-center rounded-lg border bg-card text-muted-foreground shadow-xs">
              <FolderPlus className="size-5" aria-hidden />
            </div>
            <p className="text-sm font-semibold">{t("commonNoGroupsYet")}</p>
            <Button type="button" variant="link" size="sm" onClick={openDashboard}>
              {t("commonCreateAGroup")}
            </Button>
          </div>
        ) : (
          <div
            role="radiogroup"
            aria-label={t("commonGroups")}
            className="scrollbar-thin max-h-[260px] overflow-y-auto overscroll-contain p-2">
            {visible.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                {t("commonNoGroupsMatch", query)}
              </p>
            )}
            {visible.map((group) => (
              <label
                key={group.id}
                style={!query && group.depth ? { paddingLeft: 12 + group.depth * 16 } : undefined}
                className={cn(
                  "flex h-10 cursor-pointer items-center gap-3 rounded-md px-3 text-sm transition-colors hover:bg-accent/60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50",
                  selected === group.id && "bg-accent"
                )}>
                <input
                  type="radio"
                  name="nestfeed-group"
                  value={group.id}
                  checked={selected === group.id}
                  onChange={() => setSelected(group.id)}
                  className="peer sr-only"
                />
                <span className="grid size-7 shrink-0 place-items-center rounded-md border bg-background">
                  <GroupIcon icon={group.icon} color={iconColor(dark)} />
                </span>
                <span className="min-w-0 flex-1 truncate">{group.name}</span>
                <Check
                  aria-hidden
                  className="size-4 text-primary opacity-0 peer-checked:opacity-100"
                />
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <div className="flex justify-end gap-2 border-t bg-muted/40 px-5 py-3">
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          {t("commonCancel")}
        </Button>
        <Button type="submit" size="sm" disabled={!selectedGroup || submitting}>
          {submitting && <Loader2 className="animate-spin" />}
          {submitting ? t("commonSaving") : t("commonSaveToGroup")}
        </Button>
      </div>
    </form>
  )
}

function ListSkeleton() {
  return (
    <div className="space-y-1 p-2" role="status" aria-label={t("commonLoading")}>
      {[70, 55, 62].map((width) => (
        <div key={width} className="flex h-10 items-center gap-3 px-3">
          <span className="size-7 animate-pulse rounded-md bg-muted" />
          <span
            className="h-3 animate-pulse rounded-full bg-muted"
            style={{ width: `${width}%` }}
          />
        </div>
      ))}
    </div>
  )
}
