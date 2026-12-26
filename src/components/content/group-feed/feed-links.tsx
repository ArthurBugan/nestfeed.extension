import { ArrowUpRight } from "lucide-react"
import { useId, useState } from "react"

import { t, tp } from "@/lib/i18n"
import { cn } from "@/lib/utils"

import { LinkFavicon } from "../link-favicon"
import type { CustomLink } from "../lib/custom-link"
import { ytf } from "./feed-styles"

/** Links shown before "Show all": about two rows on a typical window. */
export const LINKS_COLLAPSED = 8

/**
 * The group's saved links (pages from other sites), as compact cards above
 * the video feed. Each card is a real link that opens in a new tab.
 */
export function FeedLinks({ links, className }: { links: CustomLink[]; className?: string }) {
  const headingId = useId()
  const listId = useId()
  const [showAll, setShowAll] = useState(false)
  if (links.length === 0) return null
  const collapsible = links.length > LINKS_COLLAPSED
  const shown = collapsible && !showAll ? links.slice(0, LINKS_COLLAPSED) : links

  return (
    <section aria-labelledby={headingId} data-feed-links className={className}>
      <div className="flex items-baseline gap-2 pb-3">
        <h3 id={headingId} className="m-0 text-xl leading-7 font-bold">
          {t("feedLinksHeading")}
        </h3>
        <span className={cn("text-sm", ytf.textSecondary)}>{tp("linksCount", links.length)}</span>
        {collapsible && (
          <button
            type="button"
            aria-expanded={showAll}
            aria-controls={listId}
            onClick={() => setShowAll(!showAll)}
            className={cn("ml-auto cursor-pointer rounded text-sm font-medium text-(--nf-yt-cta)", ytf.focus)}>
            {showAll ? t("feedLinksShowLess") : t("feedLinksShowAll", links.length)}
          </button>
        )}
      </div>
      <ul
        id={listId}
        role="list"
        className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3 p-0">
        {shown.map((link) => (
          <li key={link.id} className="min-w-0">
            <a
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              title={link.href}
              className={cn(
                "group/link flex h-16 items-center gap-3 rounded-xl px-3 no-underline transition-colors",
                ytf.surface,
                "hover:bg-(--nf-yt-active)",
                ytf.text,
                ytf.focus
              )}>
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-(--nf-yt-bg)">
                <LinkFavicon icons={link.icons} className={cn("size-6", ytf.textSecondary)} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm leading-5 font-medium">{link.name}</span>
                <span className={cn("block truncate text-xs leading-[18px]", ytf.textSecondary)}>
                  {link.domain}
                </span>
              </span>
              <ArrowUpRight
                aria-hidden
                className={cn(
                  "size-4 shrink-0 opacity-0 transition-opacity group-hover/link:opacity-100 group-focus-visible/link:opacity-100",
                  ytf.textSecondary
                )}
              />
              <span className="sr-only">{t("linkOpensInNewTab")}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
