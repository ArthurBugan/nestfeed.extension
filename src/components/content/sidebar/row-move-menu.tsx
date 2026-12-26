import * as Menu from "@radix-ui/react-dropdown-menu"
import { ArrowDown, ArrowUp, ChevronRight, Copy, FolderInput, FolderUp } from "lucide-react"
import { useMemo, useRef, type ReactNode } from "react"

import { neighbourMove, planGroupMove } from "@/lib/group-moves"
import { cn } from "@/lib/utils"

import type { ChannelRecord, GroupRef } from "../../dnd/use-group-moves"
import { useContentContext } from "../content-root"
import { buildGroupTree, flattenGroupTree, type FlatGroup } from "../lib/group-tree"
import { stopKeyPropagation } from "../search-field"
import { useGuideDnd } from "./guide-dnd"
import { yt } from "./yt-styles"
import { t } from "@/lib/i18n"

/**
 * Keyboard and pointer alternative to drag & drop in the guide: a small
 * "Move…" button in a row's hover actions opening a menu with Move up/down
 * and "Move to" (and, for channels, "Copy to") a group.
 */

const itemClass =
  "flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-40 data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0"
const contentClass =
  "z-50 min-w-48 max-w-72 overflow-hidden rounded-xl border bg-popover p-1 text-popover-foreground shadow-xl outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
const listClass = "max-h-[min(360px,60vh)] overflow-y-auto"

function useFlatGroups() {
  const dnd = useGuideDnd()
  return useMemo(() => flattenGroupTree(buildGroupTree(dnd?.groups as never)), [dnd?.groups])
}

function MenuShell({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const { overlay } = useContentContext()
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        <button
          ref={trigger}
          type="button"
          aria-label={label}
          title={label}
          // Keep the row's own click (open feed / channel link) from firing.
          onClick={(event) => event.stopPropagation()}
          className={cn(
            yt.iconButton,
            "absolute top-1 transition-opacity opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100",
            yt.text,
            yt.hoverBg,
            yt.pressBg,
            yt.focus,
            className
          )}>
          <FolderInput aria-hidden />
        </button>
      </Menu.Trigger>
      {overlay && (
        <Menu.Portal container={overlay}>
          <Menu.Content
            align="start"
            side="right"
            sideOffset={4}
            collisionPadding={8}
            className={contentClass}
            {...stopKeyPropagation}
            onCloseAutoFocus={(event) => {
              // Radix would focus the shadow host; send focus back to the trigger.
              event.preventDefault()
              trigger.current?.focus({ preventScroll: true })
            }}>
            {children}
          </Menu.Content>
        </Menu.Portal>
      )}
    </Menu.Root>
  )
}

function GroupTargets({
  groups,
  heading,
  icon,
  disabled,
  onSelect,
  topLevel
}: {
  groups: FlatGroup[]
  heading: string
  icon: ReactNode
  disabled: (group: FlatGroup) => boolean
  onSelect: (group: FlatGroup | null) => void
  /** Offer "Top level" first (groups only). */
  topLevel?: { disabled: boolean }
}) {
  const { overlay } = useContentContext()
  return (
    <Menu.Sub>
      <Menu.SubTrigger className={itemClass}>
        {icon}
        <span className="flex-1">{heading}</span>
        <ChevronRight aria-hidden className="ml-auto" />
      </Menu.SubTrigger>
      {overlay && (
        <Menu.Portal container={overlay}>
          <Menu.SubContent className={contentClass} sideOffset={4} collisionPadding={8} {...stopKeyPropagation}>
            <div className={listClass}>
              {topLevel && (
                <Menu.Item className={itemClass} disabled={topLevel.disabled} onSelect={() => onSelect(null)}>
                  <FolderUp aria-hidden />
                  {t("commonTopLevel")}
                </Menu.Item>
              )}
              {groups.map((group) => (
                <Menu.Item
                  key={group.id}
                  className={itemClass}
                  disabled={disabled(group)}
                  style={{ paddingLeft: 8 + group.depth * 14 }}
                  onSelect={() => onSelect(group)}>
                  <span className="truncate">{group.name}</span>
                </Menu.Item>
              ))}
            </div>
          </Menu.SubContent>
        </Menu.Portal>
      )}
    </Menu.Sub>
  )
}

/** "Move…" menu for a group row. */
export function GroupMoveMenu({ group, className }: { group: GroupRef; className?: string }) {
  const dnd = useGuideDnd()
  const flat = useFlatGroups()
  if (!dnd) return null
  const up = neighbourMove(dnd.groups, group.id, -1)
  const down = neighbourMove(dnd.groups, group.id, 1)
  const allowed = (targetId: string | null) =>
    planGroupMove(dnd.groups, { groupId: group.id, targetId, position: "inside" }).ok

  return (
    <MenuShell label={t("moveMenuGroup", group.name)} className={className}>
        <Menu.Label className="truncate px-2 py-1 text-xs text-muted-foreground">{group.name}</Menu.Label>
        <Menu.Item className={itemClass} disabled={!up} onSelect={() => up && dnd.moveGroup(up)}>
          <ArrowUp aria-hidden />
          {t("commonMoveUp")}
        </Menu.Item>
        <Menu.Item className={itemClass} disabled={!down} onSelect={() => down && dnd.moveGroup(down)}>
          <ArrowDown aria-hidden />
          {t("commonMoveDown")}
        </Menu.Item>
        <GroupTargets
          groups={flat}
          heading={t("commonMoveInto")}
          icon={<FolderInput aria-hidden />}
          topLevel={{ disabled: !allowed(null) }}
          disabled={(target) => !allowed(target.id)}
          onSelect={(target) =>
            dnd.moveGroup({ groupId: group.id, targetId: target?.id ?? null, position: "inside" })
          }
        />
    </MenuShell>
  )
}

/** "Move…" menu for a channel row: move or copy to another group. */
export function ChannelMoveMenu({
  channel,
  from,
  className
}: {
  channel: ChannelRecord
  from: GroupRef
  className?: string
}) {
  const dnd = useGuideDnd()
  const flat = useFlatGroups()
  if (!dnd) return null
  const select = (copy: boolean) => (target: FlatGroup | null) =>
    target && dnd.moveChannel({ channel, from, to: { id: target.id, name: target.name }, copy })

  return (
    <MenuShell label={t("moveMenuChannel", channel.name)} className={className}>
        <Menu.Label className="truncate px-2 py-1 text-xs text-muted-foreground">{channel.name}</Menu.Label>
        <GroupTargets
          groups={flat}
          heading={t("commonMoveTo")}
          icon={<FolderInput aria-hidden />}
          disabled={(target) => target.id === from.id}
          onSelect={select(false)}
        />
        <GroupTargets
          groups={flat}
          heading={t("commonCopyTo")}
          icon={<Copy aria-hidden />}
          disabled={(target) => target.id === from.id}
          onSelect={select(true)}
        />
    </MenuShell>
  )
}
