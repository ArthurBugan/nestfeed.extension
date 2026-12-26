import * as Collapsible from "@radix-ui/react-collapsible"
import { useQueryClient } from "@tanstack/react-query"
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, Plus } from "lucide-react"
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode
} from "react"

import { useGroups } from "@/hooks/useQuery/useGroups"
import { useUser } from "@/hooks/useQuery/useUser"
import { cn } from "@/lib/utils"

import { GROUPS_LIMIT, YOUTUBE_FONT, openDashboard } from "../lib/constants"
import { onGroupsChanged } from "../lib/events"
import { buildGroupTree } from "../lib/group-tree"
import { t } from "../lib/i18n"
import { Tooltip, TooltipProvider } from "../tooltip"
import { ExpandAllContext, GroupRow } from "./group-row"
import {
  EmptyGroupsRow,
  ErrorRow,
  SignedOutRow,
  SkeletonRows
} from "./sidebar-states"
import { yt } from "./yt-styles"

const OPEN_STORAGE_KEY = "nestfeed:sidebar-open"

function usePersistentOpen(defaultOpen = true) {
  const [open, setOpen] = useState(() => {
    try {
      const stored = localStorage.getItem(OPEN_STORAGE_KEY)
      return stored === null ? defaultOpen : stored === "1"
    } catch {
      return defaultOpen
    }
  })
  const update = useCallback((next: boolean) => {
    setOpen(next)
    try {
      localStorage.setItem(OPEN_STORAGE_KEY, next ? "1" : "0")
    } catch {
      // Storage can be unavailable (privacy modes); the state still works.
    }
  }, [])
  return [open, update] as const
}

/** The "My groups" section injected into YouTube's left guide. */
export function NestfeedSidebar() {
  const headingId = useId()
  const queryClient = useQueryClient()
  const { userData, loading: isLoadingUser } = useUser()
  const groupsQuery = useGroups({ limit: GROUPS_LIMIT })
  const [open, setOpen] = usePersistentOpen()
  const [expandAll, setExpandAll] = useState({ open: false, version: 0 })

  const tree = useMemo(
    () => buildGroupTree(groupsQuery.data?.data),
    [groupsQuery.data?.data]
  )
  const total = groupsQuery.data?.data?.length ?? 0

  // Another content script (quick-add, add-website) changed group membership.
  useEffect(
    () =>
      onGroupsChanged(() => {
        queryClient.invalidateQueries({ queryKey: ["groups"] })
        queryClient.invalidateQueries({ queryKey: ["group"] })
      }),
    [queryClient]
  )

  const toggleAll = () => {
    if (!open) setOpen(true)
    setExpandAll((prev) => ({ open: !prev.open, version: prev.version + 1 }))
  }

  const isLoading = isLoadingUser || (!!userData && groupsQuery.isPending)
  const signedIn = !!userData

  return (
    <TooltipProvider delayDuration={400}>
      <section
        aria-labelledby={headingId}
        style={{ fontFamily: YOUTUBE_FONT }}
        className={cn("my-3 w-full border-y py-3", yt.border, yt.text)}>
        <Collapsible.Root open={open} onOpenChange={setOpen}>
          <div className="flex h-10 items-center gap-1">
            <Collapsible.Trigger
              className={cn(
                "flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[10px] px-3 text-left",
                yt.hoverBg,
                yt.pressBg,
                yt.focus
              )}>
              <span id={headingId} className="truncate text-base font-semibold">
                {t("sidebar_groups", "My groups")}
              </span>
              <ChevronRight
                aria-hidden
                className={cn(
                  "size-4 shrink-0 transition-transform duration-200",
                  open && "rotate-90"
                )}
              />
              {signedIn && total > 0 && (
                <span className={cn("tabular-nums ml-auto text-xs", yt.textSecondary)}>
                  {total}
                </span>
              )}
            </Collapsible.Trigger>

            {signedIn && total > 0 && (
              <HeaderButton
                label={expandAll.open ? "Collapse all groups" : "Expand all groups"}
                onClick={toggleAll}>
                {expandAll.open ? <ChevronsDownUp /> : <ChevronsUpDown />}
              </HeaderButton>
            )}
            {signedIn && (
              <HeaderButton label="Create group" onClick={openDashboard}>
                <Plus />
              </HeaderButton>
            )}
          </div>

          <Collapsible.Content className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
            <div className="scrollbar-thin max-h-[50vh] overflow-y-auto overscroll-contain">
              {isLoading ? (
                <SkeletonRows label={t("sidebar_loading", "Loading groups")} />
              ) : !signedIn ? (
                <SignedOutRow onSignIn={openDashboard} />
              ) : groupsQuery.isError ? (
                <ErrorRow
                  title="Couldn't load your groups"
                  onRetry={() => groupsQuery.refetch()}
                />
              ) : tree.length === 0 ? (
                <EmptyGroupsRow onCreate={openDashboard} />
              ) : (
                <ExpandAllContext.Provider value={expandAll}>
                  {tree.map((node) => (
                    <GroupRow key={node.id} node={node} />
                  ))}
                </ExpandAllContext.Provider>
              )}
            </div>
          </Collapsible.Content>
        </Collapsible.Root>
      </section>
    </TooltipProvider>
  )
}

function HeaderButton({
  label,
  onClick,
  children
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip label={label}>
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className={cn(
          "grid size-9 shrink-0 cursor-pointer place-items-center rounded-full [&_svg]:size-[18px]",
          yt.hoverBg,
          yt.pressBg,
          yt.focus
        )}>
        {children}
      </button>
    </Tooltip>
  )
}
