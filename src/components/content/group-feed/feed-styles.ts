import type { CSSProperties } from "react"

/**
 * YouTube-native look for the group feed and the feed filter chips. Builds on
 * the --nf-yt-* bridge from lib/shadow-style.ts and adds the page background
 * (needed to cover YouTube's content), scoped to these components.
 */
export const pageBackground = (dark: boolean) =>
  ({
    "--nf-yt-bg": dark
      ? "var(--yt-sys-color-baseline--base-background, #0f0f0f)"
      : "var(--yt-sys-color-baseline--base-background, #ffffff)"
  }) as CSSProperties

export const ytf = {
  bg: "bg-(--nf-yt-bg)",
  text: "text-(--nf-yt-text)",
  textSecondary: "text-(--nf-yt-text-secondary)",
  hoverBg: "hover:bg-(--nf-yt-hover)",
  surface: "bg-(--nf-yt-hover)",
  border: "border-(--nf-yt-divider)",
  focus:
    "outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-(--nf-yt-bg) focus-visible:ring-(--nf-yt-cta)",
  /** YouTube's filter chip (Home / Subscriptions chip bar). */
  chip:
    "inline-flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors select-none",
  chipIdle: "bg-(--nf-yt-hover) text-(--nf-yt-text) hover:bg-(--nf-yt-active)",
  chipActive: "bg-(--nf-yt-text) text-(--nf-yt-bg)",
  iconButton:
    "grid size-10 shrink-0 cursor-pointer place-items-center rounded-full transition-colors hover:bg-(--nf-yt-hover) active:bg-(--nf-yt-active) [&_svg]:size-5"
} as const
