import type { FlatGroup } from "../lib/group-tree"
import { parseChannelIdentity, type ChannelIdentity } from "../lib/youtube"
import { t, tp } from "@/lib/i18n"

/** The bits of a group a card badge needs. */
export type BadgeGroup = Pick<FlatGroup, "id" | "name" | "icon">

/**
 * Channel → groups lookup built once per groups response, so hundreds of
 * cards can be matched with two Map reads each instead of scanning every
 * group's channel list per card.
 */
export interface ChannelIndex {
  lookup(identity: ChannelIdentity | null | undefined): BadgeGroup[]
  /** Changes whenever memberships change; cheap equality for re-renders. */
  version: string
}

export const EMPTY_INDEX: ChannelIndex = { lookup: () => [], version: "" }

export function buildChannelIndex(groups: FlatGroup[]): ChannelIndex {
  const byKey = new Map<string, BadgeGroup[]>()
  const parts: string[] = []

  const add = (key: string, group: BadgeGroup) => {
    const list = byKey.get(key)
    if (!list) byKey.set(key, [group])
    else if (!list.some((g) => g.id === group.id)) list.push(group)
  }

  for (const group of groups) {
    const ref: BadgeGroup = { id: group.id, name: group.name, icon: group.icon }
    parts.push(`${group.id}:${group.name}:${group.icon}`)
    for (const channel of group.channels ?? []) {
      for (const value of [channel.channelId, channel.url]) {
        const { ucId, handle } = parseChannelIdentity(value)
        if (ucId) add(`uc:${ucId}`, ref)
        if (handle) add(`h:${handle}`, ref)
      }
      parts.push(channel.id)
    }
  }

  return {
    version: parts.join("|"),
    lookup(identity) {
      if (!identity) return []
      const fromId = identity.ucId ? byKey.get(`uc:${identity.ucId}`) ?? [] : []
      const fromHandle = identity.handle ? byKey.get(`h:${identity.handle}`) ?? [] : []
      if (!fromHandle.length) return fromId
      if (!fromId.length) return fromHandle
      const merged = [...fromId]
      for (const group of fromHandle) if (!merged.some((g) => g.id === group.id)) merged.push(group)
      return merged
    }
  }
}

/** Visible badge text: the group's name, or "N groups". */
export function badgeLabel(groups: BadgeGroup[]) {
  if (groups.length === 0) return ""
  if (groups.length === 1) return groups[0].name
  return tp("groupsCount", groups.length)
}

/** Accessible label / tooltip for a badge. */
export function badgeDescription(groups: BadgeGroup[]) {
  if (groups.length === 0) return t("cardsAddToNestfeedGroup")
  return t("cardsInGroups", groups.map((g) => g.name).join(", "))
}
