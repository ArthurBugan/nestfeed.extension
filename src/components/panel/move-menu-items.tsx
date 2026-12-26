import { ArrowDown, ArrowUp, Copy, FolderInput, FolderUp } from "lucide-react"
import { useMemo, type ReactNode } from "react"

import {
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from "@/components/ui/dropdown-menu"
import { neighbourMove, planGroupMove } from "@/lib/group-moves"

import { useTreeDnd } from "../dnd/tree-dnd"
import type { ChannelRecord } from "../dnd/use-group-moves"
import { buildGroupTree, normalizeGroups, type GroupNode } from "./lib/group-tree"
import { t } from "@/lib/i18n"

/**
 * Menu alternatives to drag & drop in the side panel's row menus: Move
 * up/down and "Move into…" for groups, "Move to…"/"Copy to…" for channels.
 */

interface FlatTarget {
  id: string
  name: string
  depth: number
}

function flatten(nodes: GroupNode[]): FlatTarget[] {
  return nodes.flatMap((node) => [
    { id: node.id, name: node.name, depth: node.depth },
    ...flatten(node.children)
  ])
}

function useTargets() {
  const dnd = useTreeDnd()
  return useMemo(
    () => flatten(buildGroupTree(normalizeGroups(dnd?.groups as never))),
    [dnd?.groups]
  )
}

function TargetSub({
  label,
  icon,
  targets,
  disabled,
  onSelect,
  topLevel
}: {
  label: string
  icon: ReactNode
  targets: FlatTarget[]
  disabled: (target: FlatTarget) => boolean
  onSelect: (target: FlatTarget | null) => void
  topLevel?: { disabled: boolean }
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        {icon}
        {label}
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent
          // Narrow: the side panel leaves ~150px beside the parent menu.
          collisionPadding={4}
          className="max-h-[min(320px,70vh)] w-36 overflow-y-auto">
          {topLevel && (
            <DropdownMenuItem disabled={topLevel.disabled} onSelect={() => onSelect(null)}>
              <FolderUp />
              {t("commonTopLevel")}
            </DropdownMenuItem>
          )}
          {targets.map((target) => (
            <DropdownMenuItem
              key={target.id}
              disabled={disabled(target)}
              style={{ paddingLeft: 8 + target.depth * 12 }}
              onSelect={() => onSelect(target)}>
              <span className="truncate">{target.name}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  )
}

export function GroupMoveItems({ groupId }: { groupId: string }) {
  const dnd = useTreeDnd()
  const targets = useTargets()
  if (!dnd) return null
  const up = neighbourMove(dnd.groups, groupId, -1)
  const down = neighbourMove(dnd.groups, groupId, 1)
  const allowed = (targetId: string | null) =>
    planGroupMove(dnd.groups, { groupId, targetId, position: "inside" }).ok
  return (
    <>
      <DropdownMenuItem disabled={!up} onSelect={() => up && dnd.moveGroup(up)}>
        <ArrowUp />
        {t("commonMoveUp")}
      </DropdownMenuItem>
      <DropdownMenuItem disabled={!down} onSelect={() => down && dnd.moveGroup(down)}>
        <ArrowDown />
        {t("commonMoveDown")}
      </DropdownMenuItem>
      <TargetSub
        label={t("commonMoveInto")}
        icon={<FolderInput />}
        targets={targets}
        topLevel={{ disabled: !allowed(null) }}
        disabled={(target) => !allowed(target.id)}
        onSelect={(target) =>
          dnd.moveGroup({ groupId, targetId: target?.id ?? null, position: "inside" })
        }
      />
    </>
  )
}

export function ChannelMoveItems({ channel, groupId }: { channel: ChannelRecord; groupId: string }) {
  const dnd = useTreeDnd()
  const targets = useTargets()
  if (!dnd) return null
  const from = { id: groupId, name: targets.find((target) => target.id === groupId)?.name ?? t("commonGroupFallback") }
  const select = (copy: boolean) => (target: FlatTarget | null) =>
    target && dnd.moveChannel({ channel, from, to: { id: target.id, name: target.name }, copy })
  return (
    <>
      <TargetSub
        label={t("commonMoveTo")}
        icon={<FolderInput />}
        targets={targets}
        disabled={(target) => target.id === groupId}
        onSelect={select(false)}
      />
      <TargetSub
        label={t("commonCopyTo")}
        icon={<Copy />}
        targets={targets}
        disabled={(target) => target.id === groupId}
        onSelect={select(true)}
      />
    </>
  )
}
