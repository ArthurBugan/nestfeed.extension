import * as Popover from "@radix-ui/react-popover"
import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"

import { useGroups } from "@/hooks/useQuery/useGroups"
import { useUser } from "@/hooks/useQuery/useUser"
import { cn } from "@/lib/utils"

import { useContentContext } from "../content-root"
import { useYouTubeLocation } from "../hooks/use-youtube-location"
import { buildGroupTree, flattenGroupTree } from "../lib/group-tree"
import { toShadowCss } from "../lib/shadow-style"
import { EMPTY_CHANNEL, type ChannelInfo } from "../lib/youtube"
import { GROUPS_PARAMS, useQuickAdd } from "../quick-add/use-quick-add"
import { askBridge } from "./bridge"
import { readCardChannel, readHeaderChannel } from "./card-channel"
import { CardScanner, type CardOpenRequest, type PillKind, type PillMount } from "./card-scanner"
import { buildChannelIndex } from "./channel-index"
import { QuickAddPopover } from "./quick-add-popover"
import { ChannelQuickAddPill, useGroupsChangedRefresh } from "./quick-add-pill"
import { useResolvedChannel } from "./use-resolved-channel"

const PILL_TAG = "nestfeed-channel-pill"

/**
 * Channel actions outside the watch page: the quick-add pill in channel page
 * headers and on search-result channel cards, plus group badges and a hover
 * "+" on every video card, all sharing one React root, one query cache and
 * one popover.
 */
export function ChannelActionsApp({ cssText }: { cssText: string }) {
  const { userData, loading } = useUser()
  if (loading || !userData?.email) return null
  return <SignedInActions cssText={cssText} />
}

function useSharedSheet(cssText: string) {
  return useMemo(() => {
    const css = toShadowCss(cssText, { hostDisplay: "inline-flex" })
    let sheet: CSSStyleSheet | null = null
    try {
      sheet = new CSSStyleSheet()
      sheet.replaceSync(css)
    } catch {
      sheet = null
    }
    return { css, sheet }
  }, [cssText])
}

function SignedInActions({ cssText }: { cssText: string }) {
  useGroupsChangedRefresh()
  const { dark } = useContentContext()
  const groupsQuery = useGroups(GROUPS_PARAMS)
  const styles = useSharedSheet(cssText)
  const [pills, setPills] = useState<PillMount[]>([])
  const [request, setRequest] = useState<CardOpenRequest | null>(null)
  const scannerRef = useRef<CardScanner | null>(null)

  const index = useMemo(
    () => buildChannelIndex(flattenGroupTree(buildGroupTree(groupsQuery.data?.data))),
    [groupsQuery.data?.data]
  )

  useEffect(() => {
    const createPillHost = (kind: PillKind) => {
      const host = document.createElement(PILL_TAG)
      host.style.cssText =
        kind === "header" ? "display:inline-flex;align-items:center;vertical-align:top" : "display:inline-flex;align-items:center"
      const root = host.attachShadow({ mode: "open" })
      let adopted = false
      if (styles.sheet) {
        try {
          root.adoptedStyleSheets = [styles.sheet]
          adopted = true
        } catch {
          adopted = false
        }
      }
      if (!adopted) {
        const style = document.createElement("style")
        style.textContent = styles.css
        root.appendChild(style)
      }
      const container = document.createElement("div")
      container.setAttribute("data-container", "")
      root.appendChild(container)
      return host
    }

    const scanner = new CardScanner({
      createPillHost,
      onPillsChange: setPills,
      onOpen: (next) =>
        setRequest((prev) =>
          prev && prev.id === next.id && prev.trigger === next.trigger ? null : next
        )
    })
    scannerRef.current = scanner
    scanner.start()
    return () => {
      scanner.stop()
      scannerRef.current = null
    }
  }, [styles])

  useEffect(() => scannerRef.current?.setIndex(index), [index])
  useEffect(() => scannerRef.current?.setDark(dark), [dark])
  useEffect(() => {
    if (!request) scannerRef.current?.setOpen(null)
  }, [request])

  // Close the card popover when YouTube navigates away.
  useEffect(() => {
    const close = () => setRequest(null)
    document.addEventListener("yt-navigate-start", close)
    return () => document.removeEventListener("yt-navigate-start", close)
  }, [])

  return (
    <>
      {pills.map((pill) => {
        const container = pill.host.shadowRoot?.querySelector<HTMLElement>("[data-container]")
        return container
          ? createPortal(
              <div className={cn("nf-root flex items-center", dark && "dark")}>
                <PagePill pill={pill} />
              </div>,
              container,
              pill.key
            )
          : null
      })}
      {request && <CardPopover key={request.id} request={request} onClose={() => setRequest(null)} />}
    </>
  )
}

const sameInfo = (a: ChannelInfo, b: ChannelInfo) =>
  a.ucId === b.ucId &&
  a.handle === b.handle &&
  a.channelName === b.channelName &&
  a.thumbnail === b.thumbnail &&
  a.channelUrl === b.channelUrl

function readPill(pill: PillMount): ChannelInfo {
  const bridge = askBridge(pill.scope)
  return pill.kind === "header"
    ? readHeaderChannel(pill.scope, location.pathname, bridge)
    : readCardChannel(pill.scope, bridge)
}

/** Keeps a pill's channel fresh: YouTube swaps header content in place on navigation. */
function usePillChannel(pill: PillMount) {
  const href = useYouTubeLocation()
  const [info, setInfo] = useState<ChannelInfo>(() => readPill(pill))

  useEffect(() => {
    let frame = 0
    const read = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const next = readPill(pill)
        setInfo((prev) => (sameInfo(prev, next) ? prev : next))
      })
    }
    read()
    const observer = new MutationObserver(read)
    observer.observe(pill.scope, { subtree: true, childList: true, characterData: true })
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [pill, href])

  return useResolvedChannel(info)
}

function PagePill({ pill }: { pill: PillMount }) {
  const channel = usePillChannel(pill)
  return <ChannelQuickAddPill channel={channel} variant={pill.kind} />
}

/** The single popover every video card's "+" / badge opens. */
function CardPopover({ request, onClose }: { request: CardOpenRequest; onClose: () => void }) {
  const channel = useResolvedChannel(request.channel ?? EMPTY_CHANNEL, request.videoId)
  const quickAdd = useQuickAdd(channel)
  const virtualRef = useMemo(
    () => ({ current: { getBoundingClientRect: () => request.trigger.getBoundingClientRect() } }),
    [request]
  )

  return (
    <QuickAddPopover
      channel={channel}
      quickAdd={quickAdd}
      open
      onOpenChange={(open) => !open && onClose()}
      getReturnFocus={() => request.trigger}
      anchor={<Popover.Anchor virtualRef={virtualRef} />}
    />
  )
}
