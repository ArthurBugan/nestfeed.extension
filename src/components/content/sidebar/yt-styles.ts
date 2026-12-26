/**
 * Class fragments that make injected rows read as part of YouTube's guide.
 * Colors come from the --nf-yt-* bridge in lib/shadow-style.ts, which reads
 * YouTube's own theme variables and falls back per light/dark theme.
 */
export const yt = {
  text: "text-(--nf-yt-text)",
  textSecondary: "text-(--nf-yt-text-secondary)",
  hoverBg: "hover:bg-(--nf-yt-hover)",
  activeBg: "bg-(--nf-yt-hover)",
  pressBg: "active:bg-(--nf-yt-active)",
  border: "border-(--nf-yt-divider)",
  skeleton: "bg-(--nf-yt-hover)",
  focus:
    "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--nf-yt-cta)",
  /** A 40px guide entry: 12px side padding, 24px icon slot, 24px gap. */
  row: "flex h-10 w-full min-w-0 items-center gap-6 rounded-[10px] px-3 text-left text-sm leading-5 no-underline select-none",
  /** Round 32px icon button that sits at the end of a row or heading. */
  iconButton:
    "grid size-8 shrink-0 cursor-pointer place-items-center rounded-full [&_svg]:size-5"
} as const

/** Indent per tree level, so nested groups and channels stay visibly grouped. */
export const INDENT_PX = 16
export const rowIndent = (depth: number) =>
  depth > 0 ? { paddingLeft: 12 + depth * INDENT_PX } : undefined

/** "1.2K"-style compact count so it never steals width from the label. */
export function compactCount(count: number) {
  if (count < 1000) return String(count)
  if (count < 10_000) return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}K`
  return `${Math.floor(count / 1000)}K`
}
