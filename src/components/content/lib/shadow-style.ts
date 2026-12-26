/**
 * Shadow-DOM styling for content-script UI.
 *
 * src/style.css is written for extension pages, so two things need adjusting
 * before it is injected into a shadow root on youtube.com:
 *
 * 1. Design tokens are declared on `:root`, which never matches inside a
 *    shadow tree. Every `:root` selector is widened to `:root, :host`.
 * 2. Tailwind's scale is rem based; PostCSS rewrites rem to px (16px base) so
 *    YouTube's html { font-size: 10px } has no effect. Content UI also pins
 *    the core scale in px so a `p-3` / `text-sm` / `rounded-lg` here renders
 *    exactly like on nestfeed.app, whatever the host page does.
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
/*
 * YouTube theme bridge. YouTube's current design system exposes
 * --yt-sys-color-baseline--*; older builds used --yt-spec-*. Both inherit into
 * the shadow root from <html>. The last fallback follows our own .dark class
 * (set from html[dark]) so rows never end up dark-on-dark.
 */
.nf-root {
  --nf-yt-text: var(--yt-sys-color-baseline--text-primary, var(--yt-spec-text-primary, #0f0f0f));
  --nf-yt-text-secondary: var(--yt-sys-color-baseline--text-secondary, var(--yt-spec-text-secondary, #606060));
  --nf-yt-hover: var(--yt-sys-color-baseline--additive-background, var(--yt-spec-badge-chip-background, rgba(0, 0, 0, 0.05)));
  --nf-yt-active: var(--yt-sys-color-baseline--outline, var(--yt-spec-10-percent-layer, rgba(0, 0, 0, 0.1)));
  --nf-yt-divider: var(--yt-sys-color-baseline--outline, var(--yt-spec-10-percent-layer, rgba(0, 0, 0, 0.1)));
  --nf-yt-cta: var(--yt-sys-color-baseline--call-to-action, var(--yt-spec-call-to-action, #065fd4));
}
.nf-root.dark {
  --nf-yt-text: var(--yt-sys-color-baseline--text-primary, var(--yt-spec-text-primary, #f1f1f1));
  --nf-yt-text-secondary: var(--yt-sys-color-baseline--text-secondary, var(--yt-spec-text-secondary, #aaaaaa));
  --nf-yt-hover: var(--yt-sys-color-baseline--additive-background, var(--yt-spec-badge-chip-background, rgba(255, 255, 255, 0.1)));
  --nf-yt-active: var(--yt-sys-color-baseline--outline, var(--yt-spec-10-percent-layer, rgba(255, 255, 255, 0.2)));
  --nf-yt-divider: var(--yt-sys-color-baseline--outline, var(--yt-spec-10-percent-layer, rgba(255, 255, 255, 0.2)));
  --nf-yt-cta: var(--yt-sys-color-baseline--call-to-action, var(--yt-spec-call-to-action, #3ea6ff));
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

/**
 * Chrome ignores `@property` inside shadow roots, so Tailwind v4 utilities
 * that rely on registered defaults (shadow-*, ring-*, translate-*, scale-*,
 * the enter/exit animations) would read undefined variables. Re-declare every
 * registered initial value as a plain custom property, as Tailwind's own
 * fallback for browsers without @property does.
 */
export function propertyFallbacks(cssText: string): string {
  const decls: string[] = []
  const re = /@property\s+(--[\w-]+)\s*\{([^}]*)\}/g
  for (const [, name, body] of cssText.matchAll(re)) {
    const initial = body.match(/initial-value:\s*([^;]+);?/)
    if (initial) decls.push(`${name}: ${initial[1].trim()};`)
  }
  return decls.length
    ? `@layer properties {\n  :host, *, ::before, ::after, ::backdrop {\n    ${decls.join("\n    ")}\n  }\n}`
    : ""
}

export function toShadowCss(cssText: string, options: ShadowStyleOptions = {}) {
  const host = options.hostDisplay
    ? `:host { display: ${options.hostDisplay}; }`
    : ""
  return `${cssText.replace(/:root\b(?!\s*,\s*:host)/g, ":root, :host")}\n${propertyFallbacks(cssText)}\n${CONTENT_SCALE}\n${host}`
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

/*
 * Shared constructable stylesheets.
 *
 * Every content script inlines the same ~85 KB stylesheet, and each one mounts
 * several shadow roots (inline UI, overlay portal, pills). Parsing it once per
 * root is the main first-render cost of the injected UI, so the parsed sheet is
 * cached per (cssText, hostDisplay) and adopted by every root. The cache lives
 * on globalThis, which content scripts of the extension share within a frame
 * (one isolated world), so all scripts reuse one sheet.
 */
const SHEET_CACHE_KEY = "__nestfeedShadowSheets"

interface SheetEntry {
  css: string
  sheet: CSSStyleSheet | null | undefined
}

type SheetCache = Map<string, Map<string, SheetEntry>>

function sheetEntry(cssText: string, options: ShadowStyleOptions): SheetEntry {
  const g = globalThis as typeof globalThis & { [SHEET_CACHE_KEY]?: SheetCache }
  const cache = (g[SHEET_CACHE_KEY] ??= new Map())
  let byHost = cache.get(cssText)
  if (!byHost) cache.set(cssText, (byHost = new Map()))
  const key = options.hostDisplay ?? ""
  let entry = byHost.get(key)
  if (!entry) byHost.set(key, (entry = { css: toShadowCss(cssText, options), sheet: undefined }))
  return entry
}

/**
 * The parsed shadow stylesheet for `cssText`, built once per frame. `null`
 * where constructable stylesheets are unavailable.
 */
export function getShadowSheet(
  cssText: string,
  options: ShadowStyleOptions = {}
): CSSStyleSheet | null {
  const entry = sheetEntry(cssText, options)
  if (entry.sheet === undefined) {
    try {
      entry.sheet = new CSSStyleSheet()
      entry.sheet.replaceSync(entry.css)
    } catch {
      entry.sheet = null
    }
  }
  return entry.sheet
}

/**
 * Styles a shadow root with the shared sheet (adoptedStyleSheets), falling
 * back to a <style> element where adoption is unsupported or refused (e.g.
 * Firefox content scripts, whose sheets belong to another compartment).
 * `extraCss` goes in a small per-root <style> element.
 */
export function applyShadowStyle(
  root: ShadowRoot,
  cssText: string,
  options: ShadowStyleOptions & { extraCss?: string } = {}
) {
  const { extraCss, ...sheetOptions } = options
  const sheet = getShadowSheet(cssText, sheetOptions)
  let adopted = false
  if (sheet) {
    try {
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]
      adopted = root.adoptedStyleSheets.includes(sheet)
    } catch {
      adopted = false
    }
  }
  if (!adopted) {
    const style = document.createElement("style")
    style.textContent = sheetEntry(cssText, sheetOptions).css
    root.prepend(style)
  }
  if (extraCss) {
    const style = document.createElement("style")
    style.textContent = extraCss
    root.appendChild(style)
  }
}

/** Plasmo `createShadowRoot` export: an open shadow root using the shared sheet. */
export function shadowRootFactory(
  cssText: string,
  options: ShadowStyleOptions & { extraCss?: string } = {}
) {
  return (host: HTMLElement) => {
    const root = host.attachShadow({ mode: "open" })
    applyShadowStyle(root, cssText, options)
    return root
  }
}
