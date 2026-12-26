/**
 * Finds YouTube cards and channel action rows, and keeps Nestfeed's UI on
 * them across infinite scroll, SPA navigations and YouTube re-rendering.
 *
 * Cost model (pages hold hundreds of cards):
 * - one MutationObserver; records are filtered (player churn, our own nodes)
 *   and a scan is batched to at most one per animation frame + 250ms;
 * - a scan is a handful of querySelectorAll calls plus a Map lookup and one
 *   attribute read per card; unchanged cards cost nothing else;
 * - new/recycled cards are only identified and decorated when they come near
 *   the viewport (one shared IntersectionObserver);
 * - per-card UI is two tiny shadow hosts sharing one stylesheet, and every
 *   card shares a single popover (rendered by React elsewhere).
 */
import { askBridge, onBridgeReady } from "./bridge"
import {
  channelFromPath,
  getCardVideoHref,
  getCardVideoId,
  isChannelPath,
  readCardChannel,
  sameIdentity
} from "./card-channel"
import {
  ADD_TAG,
  BADGE_TAG,
  createAddButton,
  createBadge,
  installPageStyles,
  renderAddButton,
  renderBadge,
  setControlOpen,
  type CardControl
} from "./card-dom"
import { EMPTY_INDEX, type ChannelIndex } from "./channel-index"
import {
  CARD_SELECTOR,
  CHANNEL_HEADER_ANCHORS,
  CHANNEL_RENDERER_ANCHOR,
  getBadgeSlot,
  getChannelHeader,
  getThumbnailSlot,
  isIgnoredCard
} from "./selectors"
import type { ChannelIdentity, ChannelInfo } from "../lib/youtube"

export interface CardOpenRequest {
  /** Stable id of the card for this open (cards are recycled). */
  id: number
  channel: ChannelInfo
  videoId: string | null
  /** The focusable button that opened it (inside a card shadow root). */
  trigger: HTMLButtonElement
}

export type PillKind = "header" | "compact"

/** A mount point for a full React pill (channel header, search channel card). */
export interface PillMount {
  key: string
  kind: PillKind
  /** Light-DOM host inserted into YouTube's button row. */
  host: HTMLElement
  /** Element to read the channel from. */
  scope: Element
}

export interface ScannerOptions {
  onOpen: (request: CardOpenRequest) => void
  onPillsChange: (pills: PillMount[]) => void
  /** Creates the host element (with styled shadow root) for a React pill. */
  createPillHost: (kind: PillKind) => HTMLElement
}

interface CardState {
  id: number
  /** Video href when last processed; a change means YouTube recycled the card. */
  key: string
  processed: boolean
  channel: ChannelInfo | null
  add: CardControl | null
  badge: CardControl | null
}

const PLAYER = "#movie_player, ytd-player, .ytp-chrome-bottom, #ytd-player"
const SCAN_INTERVAL = 250

let nextId = 1

export class CardScanner {
  private states = new Map<Element, CardState>()
  private byId = new Map<number, Element>()
  private pills = new Map<Element, PillMount>()
  private index: ChannelIndex = EMPTY_INDEX
  private dark = false
  private openId: number | null = null
  private mutationObserver: MutationObserver | null = null
  private intersection: IntersectionObserver | null = null
  private cleanups: Array<() => void> = []
  private frame = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private lastScan = 0
  private running = false
  private pageMemo: { at: number; value: ChannelIdentity | null } | null = null
  /** The one hover "+" for every card (see trackHover). */
  private floating: CardControl | null = null
  private hoverCard: Element | null = null
  private hoverFrame = 0

  constructor(private options: ScannerOptions) {}

  start() {
    if (this.running) return
    this.running = true
    this.cleanups.push(installPageStyles())

    this.intersection = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          this.intersection?.unobserve(entry.target)
          this.process(entry.target)
        }
      },
      { rootMargin: "600px 0px" }
    )

    this.mutationObserver = new MutationObserver((records) => {
      if (records.some((record) => this.isRelevant(record))) this.schedule()
    })
    this.mutationObserver.observe(document.body ?? document.documentElement, {
      childList: true,
      subtree: true
    })

    const onNavigate = () => this.schedule(true)
    document.addEventListener("yt-navigate-finish", onNavigate)
    window.addEventListener("popstate", onNavigate)
    this.cleanups.push(() => {
      document.removeEventListener("yt-navigate-finish", onNavigate)
      window.removeEventListener("popstate", onNavigate)
    })
    // The main-world bridge may load after us: re-identify everything.
    this.cleanups.push(onBridgeReady(() => this.reidentifyAll()))
    this.cleanups.push(this.trackHover())

    this.scan()
  }

  /** Removes every injected element and listener. */
  stop() {
    if (!this.running) return
    this.running = false
    this.mutationObserver?.disconnect()
    this.intersection?.disconnect()
    cancelAnimationFrame(this.frame)
    if (this.timer) clearTimeout(this.timer)
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    for (const state of this.states.values()) {
      state.add?.host.remove()
      state.badge?.host.remove()
    }
    this.states.clear()
    this.byId.clear()
    for (const pill of this.pills.values()) pill.host.remove()
    this.pills.clear()
    this.options.onPillsChange([])
  }

  /**
   * Pointer hover shows ONE floating "+" over the hovered card's thumbnail.
   * It lives on <body> (fixed, top z-index) because YouTube's inline preview
   * player is layered over the thumbnail while hovering and would cover a
   * button placed inside the card. One delegated, rAF-throttled pointermove
   * listener; nothing per card. Keyboard users get the in-card button, which
   * only shows on focus.
   */
  private trackHover() {
    const floating = createAddButton((button) => {
      const state = this.hoverCard ? this.states.get(this.hoverCard) : null
      if (state) this.open(state, button)
    })
    floating.host.setAttribute("data-floating", "")
    floating.host.hidden = true
    document.body.appendChild(floating.host)
    this.floating = floating

    let lastEvent: PointerEvent | null = null
    const update = () => {
      this.hoverFrame = 0
      const event = lastEvent
      if (!event) return
      const path = event.composedPath()
      if (path.includes(floating.host)) return
      const target = event.target as Element | null
      const card = target?.closest?.(CARD_SELECTOR) ?? null
      const state = card ? this.states.get(card) : null
      if (card && state?.processed && getThumbnailSlot(card)) {
        this.showFloating(card)
        return
      }
      // The inline preview sits over the thumbnail, outside the card: keep the
      // button while the pointer is still within the hovered thumbnail.
      if (this.hoverCard && this.pointInThumbnail(this.hoverCard, event.clientX, event.clientY)) return
      this.hideFloating()
    }
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return
      lastEvent = event
      if (!this.hoverFrame) this.hoverFrame = requestAnimationFrame(update)
    }
    const onScroll = () => {
      if (this.hoverCard) this.positionFloating()
    }
    const onLeave = (event: MouseEvent) => {
      if (!event.relatedTarget) this.hideFloating()
    }
    document.addEventListener("pointermove", onMove, { passive: true })
    document.addEventListener("mouseout", onLeave, { passive: true })
    window.addEventListener("scroll", onScroll, { passive: true, capture: true })
    window.addEventListener("resize", onScroll, { passive: true })
    return () => {
      document.removeEventListener("pointermove", onMove)
      document.removeEventListener("mouseout", onLeave)
      window.removeEventListener("scroll", onScroll, { capture: true })
      window.removeEventListener("resize", onScroll)
      cancelAnimationFrame(this.hoverFrame)
      floating.host.remove()
      this.floating = null
      this.hoverCard = null
    }
  }

  private pointInThumbnail(card: Element, x: number, y: number) {
    const slot = getThumbnailSlot(card)
    if (!slot) return false
    const r = slot.getBoundingClientRect()
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }

  private showFloating(card: Element) {
    if (!this.floating) return
    if (this.hoverCard !== card) {
      // Keep it on the card whose popover is open.
      if (this.openId != null && this.floating.host.hasAttribute("data-open")) return
      this.hoverCard = card
      const state = this.states.get(card)
      renderAddButton(this.floating, this.index.lookup(state?.channel))
    }
    this.positionFloating()
  }

  private positionFloating() {
    const floating = this.floating
    const card = this.hoverCard
    const slot = card?.isConnected && !card.closest("[nestfeed-hidden]") ? getThumbnailSlot(card) : null
    if (!floating || !slot) return this.hideFloating(true)
    const r = slot.getBoundingClientRect()
    if (r.width < 48 || r.bottom < 0 || r.top > innerHeight) {
      floating.host.hidden = true
      return
    }
    floating.host.style.top = `${Math.round(r.top + 8)}px`
    floating.host.style.left = `${Math.round(r.left + 8)}px`
    floating.host.hidden = false
  }

  private hideFloating(force = false) {
    const floating = this.floating
    if (!floating) return
    if (!force && floating.host.hasAttribute("data-open")) return
    floating.host.hidden = true
    this.hoverCard = null
  }

  setIndex(index: ChannelIndex) {
    if (index.version === this.index.version) {
      this.index = index
      return
    }
    this.index = index
    this.renderAll()
  }

  setDark(dark: boolean) {
    if (dark === this.dark) return
    this.dark = dark
    this.renderAll()
  }

  /** Marks which card's popover is open (keeps its controls visible). */
  setOpen(id: number | null) {
    if (this.openId === id) return
    const previous = this.openId != null ? this.byId.get(this.openId) : null
    if (previous) {
      const state = this.states.get(previous)
      setControlOpen(state?.add, false)
      setControlOpen(state?.badge, false)
    }
    if (id == null && this.floating) {
      setControlOpen(this.floating, false)
      this.hideFloating()
    }
    this.openId = id
  }

  /** Current channel for an open card (it may have been re-identified). */
  getChannel(id: number) {
    const card = this.byId.get(id)
    return card ? (this.states.get(card)?.channel ?? null) : null
  }

  /* ------------------------------------------------------------------------ */

  private isRelevant(record: MutationRecord) {
    const target = record.target as Element
    if (target.nodeType !== 1) return false
    const tag = target.tagName
    if (tag === ADD_TAG.toUpperCase() || tag === BADGE_TAG.toUpperCase()) return false
    if (target.closest?.(PLAYER)) return false
    // Only our own hosts were added/removed: ignore.
    const nodes = [...Array.from(record.addedNodes), ...Array.from(record.removedNodes)]
    return nodes.some((node) => {
      if (node.nodeType !== 1) return false
      const name = (node as Element).tagName
      return name !== ADD_TAG.toUpperCase() && name !== BADGE_TAG.toUpperCase() && !(node as Element).hasAttribute?.("data-nestfeed-pill")
    })
  }

  private schedule(immediate = false) {
    if (!this.running || this.frame || this.timer) return
    const wait = immediate ? 0 : Math.max(0, SCAN_INTERVAL - (performance.now() - this.lastScan))
    this.timer = setTimeout(() => {
      this.timer = null
      this.frame = requestAnimationFrame(() => {
        this.frame = 0
        this.scan()
      })
    }, wait)
  }

  private scan() {
    if (!this.running) return
    this.lastScan = performance.now()
    this.scanPills()
    this.scanCards()
  }

  private scanCards() {
    const seen = new Set<Element>()
    for (const card of Array.from(document.querySelectorAll(CARD_SELECTOR))) {
      if (isIgnoredCard(card)) continue
      seen.add(card)
      const key = getCardVideoHref(card)
      let state = this.states.get(card)
      if (!state) {
        state = { id: nextId++, key, processed: false, channel: null, add: null, badge: null }
        this.states.set(card, state)
        this.byId.set(state.id, card)
        this.intersection?.observe(card)
        continue
      }
      if (state.key !== key) {
        // Recycled for another video: identify again when visible.
        state.key = key
        state.processed = false
        state.channel = null
        if (state.badge) state.badge.host.hidden = true
        this.intersection?.observe(card)
        continue
      }
      if (state.processed && !this.hostsInPlace(state)) this.attach(card, state)
    }

    // Forget cards YouTube removed.
    for (const [card, state] of this.states) {
      if (seen.has(card) && card.isConnected) continue
      this.intersection?.unobserve(card)
      state.add?.host.remove()
      state.badge?.host.remove()
      this.states.delete(card)
      this.byId.delete(state.id)
    }
  }

  private hostsInPlace(state: CardState) {
    return (!state.add || state.add.host.isConnected) && (!state.badge || state.badge.host.isConnected)
  }

  /** The channel page's identity, memoised per scan. */
  private pageChannel(): ChannelIdentity | null {
    if (this.pageMemo && this.pageMemo.at === this.lastScan) return this.pageMemo.value
    const value = this.readPageChannel()
    this.pageMemo = { at: this.lastScan, value }
    return value
  }

  private readPageChannel(): ChannelIdentity | null {
    if (!isChannelPath(location.pathname)) return null
    const fromPath = channelFromPath(location.pathname)
    if (fromPath.ucId) return fromPath
    const pill = Array.from(this.pills.values()).find((p) => p.kind === "header")
    const bridge = pill ? askBridge(getChannelHeader(pill.scope)) : null
    return bridge?.id ? { ucId: bridge.id, handle: fromPath.handle } : fromPath
  }

  private identify(card: Element): ChannelInfo {
    const bridge = askBridge(card)
    const info = readCardChannel(card, bridge)
    if (!info.ucId && !info.handle) {
      // Channel tabs: cards don't show the channel, it's the page's.
      const page = this.pageChannel()
      if (page && card.closest('ytd-browse[page-subtype="channels"]')) {
        info.ucId = page.ucId
        info.handle = page.handle
        info.channelId = page.ucId ?? page.handle ?? ""
      }
    }
    return info
  }

  private process(card: Element) {
    const state = this.states.get(card)
    if (!state || !card.isConnected) return
    state.channel = this.identify(card)
    state.processed = true
    this.attach(card, state)
  }

  private reidentifyAll() {
    for (const [card, state] of this.states) {
      if (!state.processed || state.channel?.ucId) continue
      state.channel = this.identify(card)
      this.render(card, state)
    }
  }

  /** Ensures the card's controls exist and sit where they belong. */
  private attach(card: Element, state: CardState) {
    const slot = getThumbnailSlot(card)
    if (slot) {
      if (!state.add) {
        state.add = createAddButton((button) => this.open(state, button))
      }
      if (state.add.host.parentElement !== slot) {
        if (getComputedStyle(slot).position === "static") (slot as HTMLElement).style.position = "relative"
        slot.appendChild(state.add.host)
      }
    }

    const onChannelPage =
      !!card.closest('ytd-browse[page-subtype="channels"]') && sameIdentity(state.channel, this.pageChannel())
    const badgeSlot = onChannelPage ? null : getBadgeSlot(card)
    if (badgeSlot) {
      if (!state.badge) state.badge = createBadge((button) => this.open(state, button))
      const host = state.badge.host
      const inPlace =
        badgeSlot.position === "afterend"
          ? host.previousElementSibling === badgeSlot.element
          : host.parentElement === badgeSlot.element
      if (!inPlace) badgeSlot.element.insertAdjacentElement(badgeSlot.position, host)
    } else if (state.badge) {
      state.badge.host.remove()
      state.badge = null
    }

    this.render(card, state)
  }

  private render(_card: Element, state: CardState) {
    const groups = this.index.lookup(state.channel)
    if (state.add) renderAddButton(state.add, groups)
    if (state.badge) renderBadge(state.badge, groups, this.dark)
  }

  private renderAll() {
    for (const [card, state] of this.states) if (state.processed) this.render(card, state)
    const hover = this.hoverCard ? this.states.get(this.hoverCard) : null
    if (this.floating && hover) renderAddButton(this.floating, this.index.lookup(hover.channel))
  }

  private open(state: CardState, trigger: HTMLButtonElement) {
    const card = this.byId.get(state.id)
    if (!card) return
    if (!state.channel) state.channel = this.identify(card)
    this.setOpen(state.id)
    setControlOpen(state.add, trigger === state.add?.button)
    setControlOpen(state.badge, trigger === state.badge?.button)
    setControlOpen(this.floating, trigger === this.floating?.button)
    this.options.onOpen({
      id: state.id,
      channel: state.channel,
      videoId: getCardVideoId(card),
      trigger
    })
  }

  /* ------------------------------------------------------------------------ */
  /* Pills (channel header, search channel cards)                             */
  /* ------------------------------------------------------------------------ */

  private scanPills() {
    const found = new Map<Element, PillKind>()
    if (isChannelPath(location.pathname)) {
      for (const selector of CHANNEL_HEADER_ANCHORS) {
        const anchor = document.querySelector(selector)
        if (anchor) {
          found.set(anchor, "header")
          break
        }
      }
    }
    if (location.pathname === "/results") {
      for (const anchor of Array.from(document.querySelectorAll(CHANNEL_RENDERER_ANCHOR)))
        found.set(anchor, "compact")
    }

    let changed = false
    for (const [anchor, pill] of this.pills) {
      if (found.get(anchor) === pill.kind && anchor.isConnected) continue
      pill.host.remove()
      this.pills.delete(anchor)
      changed = true
    }
    for (const [anchor, kind] of found) {
      let pill = this.pills.get(anchor)
      if (!pill) {
        const host = this.options.createPillHost(kind)
        host.setAttribute("data-nestfeed-pill", kind)
        pill = {
          key: `${kind}-${nextId++}`,
          kind,
          host,
          scope: kind === "header" ? getChannelHeader(anchor) : (anchor.closest("ytd-channel-renderer") ?? anchor)
        }
        this.pills.set(anchor, pill)
        changed = true
      }
      // YouTube re-renders these rows; put the host back when it's dropped.
      if (pill.host.parentElement !== anchor) anchor.appendChild(pill.host)
    }
    if (changed) this.options.onPillsChange(Array.from(this.pills.values()))
  }
}
