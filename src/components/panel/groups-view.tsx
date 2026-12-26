import { useQueryClient } from "@tanstack/react-query"
import {
  ChevronsDownUp,
  FolderKanban,
  Link2,
  Plus,
  Search,
  SearchX,
  X
} from "lucide-react"
import { useCallback, useMemo, useRef, useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from "@/components/ui/tooltip"
import { useDeleteChannelMutation } from "@/hooks/useQuery/useChannels"
import { useDeleteGroup, useGroups } from "@/hooks/useQuery/useGroups"
import { queryKeys } from "@/hooks/utils/queryKeys"
import { t, tp } from "@/lib/i18n"

import { TreeDndProvider } from "../dnd/tree-dnd"
import type { MoveNotice } from "../dnd/use-group-moves"
import { AddPageDialog } from "./add-page-dialog"
import { ChannelSearchResults } from "./channel-search-results"
import { ConfirmDialog } from "./confirm-dialog"
import { EmptyState } from "./empty-state"
import { ErrorState } from "./error-state"
import { GroupTreeItem } from "./group-tree-item"
import { useDebouncedValue } from "./hooks/use-debounced-value"
import { useExpandedGroups } from "./hooks/use-expanded-groups"
import { useSearchShortcut } from "./hooks/use-search-shortcut"
import { getErrorMessage } from "./lib/format"
import {
  buildGroupTree,
  filterGroups,
  getParentPath,
  normalizeGroups,
  type PanelGroup
} from "./lib/group-tree"
import { NEW_GROUP_URL, openExternal } from "./lib/links"
import {
  PanelActionsProvider,
  type ChannelRef,
  type PanelActions
} from "./panel-actions"
import { SectionLabel } from "./section-label"
import { GroupListSkeleton } from "./skeletons"

/** Same params as before the redesign, so the cache key stays stable. */
const GROUPS_PARAMS = { limit: 100 }
const MIN_CHANNEL_QUERY = 2
const EMPTY: never[] = []

/** Drag & drop / "Move…" results as sonner toasts, with Undo. */
function notifyMove({ variant, title, description, undo }: MoveNotice) {
  const options = {
    description,
    action: undo ? { label: t("commonUndo"), onClick: undo } : undefined
  }
  if (variant === "error") toast.error(title, options)
  else if (variant === "success") toast.success(title, options)
  else toast(title, options)
}

/** Signed-in main view: search, group tree, add page and destructive flows. */
export function GroupsView() {
  const queryClient = useQueryClient()
  const groupsQuery = useGroups(GROUPS_PARAMS)
  const groups = useMemo(
    () => normalizeGroups(groupsQuery.data?.data),
    [groupsQuery.data?.data]
  )
  const tree = useMemo(() => buildGroupTree(groups), [groups])

  const searchRef = useRef<HTMLInputElement>(null)
  useSearchShortcut(searchRef)
  const [query, setQuery] = useState("")
  const trimmedQuery = query.trim()
  const debouncedQuery = useDebouncedValue(trimmedQuery, 250)
  const isSearching = trimmedQuery.length > 0
  const matchingGroups = useMemo(
    () => filterGroups(groups, trimmedQuery),
    [groups, trimmedQuery]
  )
  const [channelResults, setChannelResults] = useState<number | null>(null)

  const { expanded, toggle, collapseAll } = useExpandedGroups()

  const [addPageState, setAddPageState] = useState<{
    open: boolean
    groupId?: string
  }>({ open: false })
  const [groupToDelete, setGroupToDelete] = useState<PanelGroup | null>(null)
  const [channelToRemove, setChannelToRemove] = useState<ChannelRef | null>(
    null
  )
  const deleteGroup = useDeleteGroup()
  const deleteChannel = useDeleteChannelMutation()

  const actions = useMemo<PanelActions>(
    () => ({
      addPage: (groupId) => setAddPageState({ open: true, groupId }),
      deleteGroup: setGroupToDelete,
      removeChannel: setChannelToRemove
    }),
    []
  )

  const handleChannelResults = useCallback(
    (count: number | null) => setChannelResults(count),
    []
  )

  const confirmDeleteGroup = () => {
    if (!groupToDelete) return
    const { id, name } = groupToDelete
    deleteGroup.mutate(id, {
      onSuccess: () => {
        toast.success(t("panelGroupDeleted"), { description: t("panelGroupDeletedDescription", name) })
        setGroupToDelete(null)
      },
      onError: (error) => {
        toast.error(t("panelDeleteGroupError"), {
          description: getErrorMessage(error, t("commonPleaseTryAgain"))
        })
      }
    })
  }

  const confirmRemoveChannel = () => {
    if (!channelToRemove) return
    const { id, name, groupId } = channelToRemove
    deleteChannel.mutate(
      { channelId: id },
      {
        onSuccess: () => {
          if (groupId)
            queryClient.invalidateQueries({ queryKey: queryKeys.group(groupId) })
          toast.success(t("panelRemovedFromGroup"), { description: name })
          setChannelToRemove(null)
        },
        onError: (error) => {
          toast.error(t("panelRemoveChannelError"), {
            description: getErrorMessage(error, t("commonPleaseTryAgain"))
          })
        }
      }
    )
  }

  const renderBody = () => {
    if (groupsQuery.isLoading) return <GroupListSkeleton />

    if (groupsQuery.isError) {
      return (
        <div className="p-3">
          <ErrorState
            title={t("commonGroupsLoadError")}
            description={getErrorMessage(groupsQuery.error, t("commonCheckConnection"))}
            onRetry={() => groupsQuery.refetch()}
            retrying={groupsQuery.isFetching}
          />
        </div>
      )
    }

    if (groups.length === 0) {
      return (
        <EmptyState
          icon={FolderKanban}
          title={t("commonNoGroupsYet")}
          description={t("panelNoGroupsDescription")}
          action={
            <Button size="sm" onClick={() => openExternal(NEW_GROUP_URL)}>
              <Plus />
              {t("commonCreateGroup")}
            </Button>
          }
        />
      )
    }

    if (isSearching) {
      const showChannels = debouncedQuery.length >= MIN_CHANNEL_QUERY
      const nothingFound =
        matchingGroups.length === 0 && (!showChannels || channelResults === 0)
      return (
        <>
          {matchingGroups.length > 0 && (
            <section aria-label={t("commonGroups")} className="px-2 pb-2">
              <SectionLabel count={matchingGroups.length}>{t("commonGroups")}</SectionLabel>
              <ul className="space-y-px">
                {matchingGroups.map((group) => (
                  <GroupTreeItem
                    key={group.id}
                    group={group}
                    subtitle={getParentPath(group, groups) || undefined}
                    draggable={false}
                    expanded={expanded}
                    onToggle={toggle}
                  />
                ))}
              </ul>
            </section>
          )}
          {showChannels && (
            <ChannelSearchResults
              query={debouncedQuery}
              onResultCount={handleChannelResults}
            />
          )}
          {nothingFound && (
            <EmptyState
              icon={SearchX}
              title={t("panelNoResults")}
              description={t("panelNoResultsDescription", trimmedQuery)}
              action={
                <Button variant="outline" size="sm" onClick={() => setQuery("")}>
                  {t("commonClearSearch")}
                </Button>
              }
            />
          )}
        </>
      )
    }

    return (
      <section aria-label={t("commonGroups")} className="px-2 pb-2">
        <SectionLabel
          count={groups.length}
          action={
            expanded.size > 0 && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="text-muted-foreground"
                    aria-label={t("panelCollapseAllGroups")}
                    onClick={collapseAll}>
                    <ChevronsDownUp />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("panelCollapseAll")}</TooltipContent>
              </Tooltip>
            )
          }>
          {t("commonGroups")}
        </SectionLabel>
        <ul className="space-y-px" aria-label={t("panelYourGroups")}>
          {tree.map((group) => (
            <GroupTreeItem
              key={group.id}
              group={group}
              expanded={expanded}
              onToggle={toggle}
            />
          ))}
        </ul>
      </section>
    )
  }

  return (
    <PanelActionsProvider value={actions}>
      <TreeDndProvider groups={groupsQuery.data?.data ?? EMPTY} notify={notifyMove}>
      <div className="flex items-center gap-2 px-3 pb-2 pt-3">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.preventDefault()
                setQuery("")
              }
            }}
            placeholder={t("panelSearchPlaceholder")}
            aria-label={t("panelSearchPlaceholder")}
            aria-keyshortcuts="/"
            className="h-9 pl-8 pr-8 [&::-webkit-search-cancel-button]:hidden"
            disabled={groupsQuery.isLoading}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("")
                searchRef.current?.focus()
              }}
              aria-label={t("commonClearSearch")}
              className="absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
              <X className="size-3.5" />
            </button>
          )}
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              aria-label={t("panelAddPageToGroup")}
              onClick={() => actions.addPage()}
              disabled={groupsQuery.isLoading}>
              <Link2 />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t("panelAddPage")}</TooltipContent>
        </Tooltip>
      </div>

      <div
        className="scrollbar-thin min-h-0 flex-1 overflow-y-auto"
        aria-busy={groupsQuery.isLoading}>
        {renderBody()}
      </div>
      <p className="sr-only" aria-live="polite">
        {isSearching ? tp("panelGroupsFound", matchingGroups.length) : ""}
      </p>

      <AddPageDialog
        open={addPageState.open}
        defaultGroupId={addPageState.groupId}
        onOpenChange={(open) => setAddPageState((s) => ({ ...s, open }))}
        groups={groups}
      />

      <ConfirmDialog
        open={!!groupToDelete}
        onOpenChange={(open) => !open && setGroupToDelete(null)}
        title={t("panelDeleteGroupTitle")}
        description={t("panelDeleteGroupDescription", groupToDelete?.name ?? "")}
        confirmText={t("panelDeleteGroupConfirm")}
        onConfirm={confirmDeleteGroup}
        pending={deleteGroup.isPending}
      />

      <ConfirmDialog
        open={!!channelToRemove}
        onOpenChange={(open) => !open && setChannelToRemove(null)}
        title={t("panelRemoveChannelTitle")}
        description={t("panelRemoveChannelDescription", channelToRemove?.name ?? "")}
        confirmText={t("panelRemoveChannelConfirm")}
        onConfirm={confirmRemoveChannel}
        pending={deleteChannel.isPending}
      />
      </TreeDndProvider>
    </PanelActionsProvider>
  )
}
