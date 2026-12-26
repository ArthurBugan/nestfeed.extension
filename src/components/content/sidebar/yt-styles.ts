/**
 * Class fragments that make injected rows read as part of YouTube's guide.
 * YouTube exposes its theme as CSS custom properties on <html>; custom
 * properties inherit into our shadow root, so these follow `html[dark]`
 * automatically. Fallbacks are the light-theme values.
 */
export const yt = {
  text: "text-[color:var(--yt-spec-text-primary,#0f0f0f)]",
  textSecondary: "text-[color:var(--yt-spec-text-secondary,#606060)]",
  hoverBg: "hover:bg-[color:var(--yt-spec-badge-chip-background,rgba(0,0,0,0.05))]",
  activeBg: "bg-[color:var(--yt-spec-10-percent-layer,rgba(0,0,0,0.1))]",
  pressBg: "active:bg-[color:var(--yt-spec-10-percent-layer,rgba(0,0,0,0.1))]",
  border: "border-[color:var(--yt-spec-10-percent-layer,rgba(0,0,0,0.1))]",
  skeleton: "bg-[color:var(--yt-spec-10-percent-layer,rgba(0,0,0,0.1))]",
  focus:
    "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--yt-spec-call-to-action,#065fd4)]"
} as const
