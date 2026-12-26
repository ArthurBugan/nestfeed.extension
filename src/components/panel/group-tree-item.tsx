import {
  ChevronRight,
  Ellipsis,
  ExternalLink,
  Link2,
  Trash2
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from "@/components/ui/collapsible"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

import { GroupChannels } from "./group-channels"
import { GroupIcon } from "./group-icon"
import type { GroupNode, PanelGroup } from "./lib/group-tree"
import { groupDashboardUrl, openExternal } from "./lib/links"
import { usePanelActions } from "./panel-actions"

const INDENT_PX = 14

interface GroupTreeItemProps {
  group: PanelGroup & { depth?: number; children?: GroupNode[] }
  expanded: ReadonlySet<string>
  onToggle: (id: string) => void
  /** Secondary line, e.g. the parent path in search results. */
  subtitle?: string
}

/**
 * One group row plus, when expanded, its sub-groups and channels. Renders
 * recursively for nested groups.
 */
export function GroupTreeItem({
  group,
  expanded,
  onToggle,
  subtitle
}: GroupTreeItemProps) {
  const isOpen = expanded.has(group.id)
  const depth = group.depth ?? 0
  const children = group.children ?? []
  const contentIndent = { paddingLeft: depth * INDENT_PX + 22 }

  return (
    <li>
      <Collapsible open={isOpen} onOpenChange={() => onToggle(group.id)}>
        <div
          className={cn(
            "group/row relative flex items-center rounded-md transition-colors",
            "hover:bg-accent/60",
            isOpen && "bg-accent/40"
          )}>
          <CollapsibleTrigger
            className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-1.5 pr-16 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            style={{ paddingLeft: depth * INDENT_PX + 6 }}>
            <ChevronRight
              aria-hidden="true"
              className={cn(
                "size-4 shrink-0 text-muted-foreground/60 transition-transform duration-200",
                isOpen && "rotate-90 text-muted-foreground"
              )}
            />
            <GroupIcon icon={group.icon} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">
                {group.name}
              </span>
              {subtitle && (
                <span className="block truncate text-xs text-muted-foreground">
                  {subtitle}
                </span>
              )}
            </span>
            <span className="sr-only">
              , {group.channelCount}{" "}
              {group.channelCount === 1 ? "channel" : "channels"}
            </span>
          </CollapsibleTrigger>

          <span
            className="tabular pointer-events-none absolute right-2 text-xs text-muted-foreground transition-opacity group-hover/row:opacity-0 group-focus-within/row:opacity-0 group-has-[[data-row-menu][data-state=open]]/row:opacity-0 pointer-coarse:hidden"
            aria-hidden="true">
            {group.channelCount}
          </span>
          <GroupMenu group={group} />
        </div>

        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          {children.length > 0 && (
            <ul className="space-y-px pt-px" aria-label={`${group.name} sub-groups`}>
              {children.map((child) => (
                <GroupTreeItem
                  key={child.id}
                  group={child}
                  expanded={expanded}
                  onToggle={onToggle}
                />
              ))}
            </ul>
          )}
          {/* A group with sub-groups doesn't need channels of its own: only
              list them when it has some, and keep the "No channels yet"
              prompt for leaf groups. */}
          {(children.length === 0 || group.channelCount > 0) && (
            <div className="py-1 pr-1" style={contentIndent}>
              <GroupChannels
                groupId={group.id}
                expectedCount={group.channelCount}
                hideEmpty={children.length > 0}
              />
            </div>
          )}
        </CollapsibleContent>
      </Collapsible>
    </li>
  )
}

function GroupMenu({ group }: { group: PanelGroup }) {
  const { addPage, deleteGroup } = usePanelActions()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          data-row-menu=""
          aria-label={`More actions for ${group.name}`}
          className="absolute right-1 text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100">
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onSelect={() => addPage(group.id)}>
          <Link2 />
          Add page to group
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => openExternal(groupDashboardUrl(group.id))}>
          <ExternalLink />
          Open in Nestfeed
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => deleteGroup(group)}>
          <Trash2 />
          Delete group
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
