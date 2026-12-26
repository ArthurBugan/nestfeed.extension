/**
 * Shadow-DOM styling for content-script UI.
 *
 * src/style.css is written for extension pages, so two things need adjusting
 * before it is injected into a shadow root on youtube.com:
 *
 * 1. Design tokens are declared on `:root`, which never matches inside a
 *    shadow tree. Every `:root` selector is widened to `:root, :host`.
 * 2. Tailwind's scale is rem based and PostCSS rewrites rem to px with a 12px
 *    base (YouTube sets html { font-size: 10px }). Content UI pins the scale
 *    back to a 16px grid with px values so a `p-3` / `text-sm` / `rounded-lg`
 *    here renders exactly like on nestfeed.app, whatever the host page does.
 */
const CONTENT_SCALE = `
:host {
  --spacing: 4px;
  --text-xs: 12px;
  --text-xs--line-height: 16px;
  --text-sm: 14px;
  --text-sm--line-height: 20px;
  --text-base: 16px;
  --text-base--line-height: 24px;
  --text-lg: 18px;
  --text-lg--line-height: 28px;
  --radius: 8px;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
.nf-root {
  font-family: var(--font-sans, system-ui, sans-serif);
  font-size: 14px;
  line-height: 20px;
  color: var(--foreground);
}
`

export interface ShadowStyleOptions {
  /** `display` of the <plasmo-csui> host element (custom elements default to inline). */
  hostDisplay?: "block" | "inline-flex" | "contents"
}

export function toShadowCss(cssText: string, options: ShadowStyleOptions = {}) {
  const host = options.hostDisplay
    ? `:host { display: ${options.hostDisplay}; }`
    : ""
  return `${cssText.replace(/:root\b(?!\s*,\s*:host)/g, ":root, :host")}\n${CONTENT_SCALE}\n${host}`
}

/** Builds the <style> element returned from a content script's `getStyle`. */
export function createShadowStyle(
  cssText: string,
  options?: ShadowStyleOptions
) {
  const style = document.createElement("style")
  style.textContent = toShadowCss(cssText, options)
  return style
}
