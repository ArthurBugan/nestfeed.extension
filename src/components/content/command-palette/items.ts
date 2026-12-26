/**
 * Palette data: groups (with their parent path), channels (deduplicated
 * across groups) and page actions, ranked by the fuzzy matcher into sections.
 * Pure functions, unit tested.
 */
import type { Channel } from "@/hooks/useQuery/useGroups"

import { getChannelHref } from "../lib/channel-url"
import type { GroupNode } from "../lib/group-tree"
import { parseChannelIdentity } from "../lib/youtube"
import { matchFields, type Field } from "./fuzzy"
import { t, type MessageKey } from "@/lib/i18n"

export const PATH_SEPARATOR = " › "

export type SectionId = "recent" | "actions" | "groups" | "channels"

export const SECTION_LABELS: Record<SectionId, MessageKey> = {
  recent: "paletteSectionRecent",
  actions: "paletteSectionActions",
  groups: "commonGroups",
  channels: "commonChannels"
}

export interface GroupItem {
  kind: "group"
  /** Stable key: "group:<id>" */
  key: string
  id: string
  name: string
  icon: string
  /** Ancestor names, root first (empty for root groups). */
  ancestors: string[]
  /** "Animes › Winter 2026" */
  path: string
  channelCount: number
  subgroupCount: number
}

export interface ChannelItem {
  kind: "channel"
  /** Stable key: "channel:<href>" */
  key: string
  name: string
  thumbnail: string
  href: string
  external: boolean
  /** Names of the groups this channel is saved in. */
  groups: string[]
}

export type ActionId = "add-channel" | "save-page" | "side-panel" | "manage-groups"

export interface ActionItem {
  kind: "action"
  key: string
  id: ActionId
  label: string
  /** Extra words that should find this action. */
  keywords?: string
  hint?: string
}

export type PaletteItem = GroupItem | ChannelItem | ActionItem

export interface RankedItem {
  item: PaletteItem
  score: number
  /** Highlight positions in the item's primary label. */
  highlight: number[]
  /** Highlight positions in the secondary text (path / groups). */
  highlightSecondary: number[]
}

export interface Section {
  id: SectionId
  label: string
  items: RankedItem[]
}

/** Depth-first list of every group with its ancestor path. */
export function buildGroupItems(roots: GroupNode[]): GroupItem[] {
  const out: GroupItem[] = []
  const visit = (nodes: GroupNode[], ancestors: string[]) => {
    for (const node of nodes) {
      out.push({
        kind: "group",
        key: `group:${node.id}`,
        id: node.id,
        name: node.name,
        icon: node.icon,
        ancestors,
        path: [...ancestors, node.name].join(PATH_SEPARATOR),
        channelCount: node.channelCount,
        subgroupCount: node.children.length
      })
      visit(node.children, [...ancestors, node.name])
    }
  }
  visit(roots, [])
  return out
}

/** Identity key: UC id / @handle for YouTube, the link otherwise. */
function channelKey(channel: Channel, href: string) {
  const isYouTube = !channel.contentType || channel.contentType === "youtube"
  if (isYouTube) {
    const { ucId, handle } = parseChannelIdentity(channel.url || channel.channelId)
    if (ucId || handle) return `channel:${ucId ?? handle}`
  }
  return `channel:${href}`
}

/** Every saved channel once, listing all the groups it belongs to. */
export function buildChannelItems(roots: GroupNode[]): ChannelItem[] {
  const byKey = new Map<string, ChannelItem>()
  const visit = (nodes: GroupNode[]) => {
    for (const node of nodes) {
      for (const channel of node.channels) {
        const { href, external } = getChannelHref(channel)
        if (!href) continue
        const key = channelKey(channel, href)
        const existing = byKey.get(key)
        if (existing) {
          if (!existing.groups.includes(node.name)) existing.groups.push(node.name)
          if (!existing.thumbnail && channel.thumbnail) existing.thumbnail = channel.thumbnail
          continue
        }
        byKey.set(key, {
          kind: "channel",
          key,
          name: channel.name || href,
          thumbnail: channel.thumbnail ?? "",
          href,
          external,
          groups: [node.name]
        })
      }
      visit(node.children)
    }
  }
  visit(roots)
  return [...byKey.values()]
}

/** Secondary line shown under an item, also searched with a lower weight. */
export function secondaryText(item: PaletteItem): string {
  if (item.kind === "group") return item.ancestors.join(PATH_SEPARATOR)
  if (item.kind === "channel") return item.groups.join(", ")
  return ""
}

export function primaryText(item: PaletteItem): string {
  return item.kind === "action" ? item.label : item.name
}

function fieldsFor(item: PaletteItem): Field[] {
  if (item.kind === "group")
    return [
      { text: item.name, weight: 1 },
      { text: item.ancestors.join(PATH_SEPARATOR), weight: 0.6 },
      // The full path lets "music jazz" or "music › jazz" find Jazz.
      { text: item.path, weight: 0.8 }
    ]
  if (item.kind === "channel")
    return [
      { text: item.name, weight: 1 },
      { text: item.groups.join(", "), weight: 0.5 }
    ]
  return [
    { text: item.label, weight: 1 },
    { text: item.keywords ?? "", weight: 0.7 }
  ]
}

export function rankItem(item: PaletteItem, query: string): RankedItem | null {
  const match = matchFields(query, fieldsFor(item))
  if (!match) return null
  let highlightSecondary = match.indices[1] ?? []
  if (item.kind === "group" && match.indices[2]?.length) {
    // Map full-path positions back onto name / ancestors.
    const offset = item.path.length - item.name.length
    const ancestorsLength = Math.max(0, offset - PATH_SEPARATOR.length)
    const onName = match.indices[2].filter((i) => i >= offset).map((i) => i - offset)
    const onAncestors = match.indices[2].filter((i) => i < ancestorsLength)
    return {
      item,
      score: match.score,
      highlight: [...new Set([...match.indices[0], ...onName])].sort((a, b) => a - b),
      highlightSecondary: [...new Set([...highlightSecondary, ...onAncestors])].sort((a, b) => a - b)
    }
  }
  return { item, score: match.score, highlight: match.indices[0], highlightSecondary }
}

export function rankItems<T extends PaletteItem>(items: T[], query: string, limit = Infinity): RankedItem[] {
  const ranked: RankedItem[] = []
  items.forEach((item) => {
    const r = rankItem(item, query)
    if (r) ranked.push(r)
  })
  if (query.trim()) {
    // Stable: equal scores keep the user's own order.
    ranked.sort((a, b) => b.score - a.score)
  }
  return ranked.slice(0, limit)
}

const plain = (item: PaletteItem): RankedItem => ({ item, score: 0, highlight: [], highlightSecondary: [] })

export interface BuildSectionsInput {
  query: string
  groups: GroupItem[]
  channels: ChannelItem[]
  actions: ActionItem[]
  /** Recently used item keys, most recent first. */
  recents: string[]
  limits?: { groups?: number; channels?: number; recent?: number }
}

/**
 * Empty query: Recent, Actions, Groups (all, in the user's order).
 * With a query: Groups, Channels, Actions, each ranked by score.
 */
export function buildSections({ query, groups, channels, actions, recents, limits = {} }: BuildSectionsInput): Section[] {
  const sections: Section[] = []
  const push = (id: SectionId, items: RankedItem[]) => {
    if (items.length) sections.push({ id, label: t(SECTION_LABELS[id]), items })
  }

  if (!query.trim()) {
    const all = new Map<string, PaletteItem>()
    for (const item of [...groups, ...channels, ...actions]) all.set(item.key, item)
    const recent = recents
      .map((key) => all.get(key))
      .filter((item): item is PaletteItem => !!item)
      .slice(0, limits.recent ?? 5)
    const recentKeys = new Set(recent.map((item) => item.key))
    push("recent", recent.map(plain))
    push("actions", actions.filter((a) => !recentKeys.has(a.key)).map(plain))
    push(
      "groups",
      groups
        .filter((g) => !recentKeys.has(g.key))
        .slice(0, limits.groups ?? Infinity)
        .map(plain)
    )
    return sections
  }

  push("groups", rankItems(groups, query, limits.groups ?? 8))
  push("channels", rankItems(channels, query, limits.channels ?? 8))
  push("actions", rankItems(actions, query))
  return sections
}

/** Flat list of items in display order (for keyboard navigation). */
export function flattenSections(sections: Section[]): RankedItem[] {
  return sections.flatMap((section) => section.items)
}

/** Index of the first item of the next/previous section, wrapping around. */
export function sectionJump(sections: Section[], active: number, direction: 1 | -1): number {
  const starts: number[] = []
  let offset = 0
  for (const section of sections) {
    starts.push(offset)
    offset += section.items.length
  }
  if (!starts.length || offset === 0) return 0
  let current = 0
  for (let i = 0; i < starts.length; i++) if (active >= starts[i]) current = i
  const next = (current + direction + starts.length) % starts.length
  return starts[next]
}

/** New recents list with `key` first, deduped and capped. */
export function pushRecent(recents: readonly string[], key: string, max = 8): string[] {
  return [key, ...recents.filter((k) => k !== key)].slice(0, max)
}
