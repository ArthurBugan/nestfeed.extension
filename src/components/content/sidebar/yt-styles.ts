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
    "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--nf-yt-cta)"
} as const
