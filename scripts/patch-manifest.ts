/**
 * Post-build manifest tweaks per browser target.
 *
 *   bun scripts/patch-manifest.ts chrome|firefox|safari
 *
 * The version always comes from package.json.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import pkg from "../package.json"

export type Target = "chrome" | "firefox" | "safari"

const BUILD_DIRS: Record<Target, string> = {
  chrome: "build/chrome-mv3-prod",
  firefox: "build/firefox-mv2-prod",
  safari: "build/safari-mv3-prod"
}

/** Localized from _locales/<lang>/messages.json (assets/locales in the repo). */
const NAME = "__MSG_extensionName__"
const SAFARI_NAME = "__MSG_extensionShortName__"
const DESCRIPTION = "__MSG_extensionDescription__"
export const DEFAULT_LOCALE = "en"

type Manifest = Record<string, any>

/**
 * Firefox add-on ID. Must match the AMO listing: once a version is signed
 * with an ID it can't change. Override with FIREFOX_ADDON_ID if the listing
 * uses another one.
 */
export const GECKO_ID =
  process.env.FIREFOX_ADDON_ID || "{f9477bdb-fc93-412a-a864-5e8667e1d8cd}"

/**
 * Nestfeed brand icons (assets/brand/nestfeed) shipped in the Firefox build,
 * copied to icons/ in the build dir. Keys are the manifest sizes.
 */
export const BRAND_ICON_SIZES = [16, 32, 48, 64, 96, 128] as const
export const BRAND_ICONS: Record<string, string> = Object.fromEntries(
  BRAND_ICON_SIZES.map((size) => [String(size), `icons/nestfeed-${size}.png`])
)
const BRAND_TARGETS: Target[] = ["firefox"]
/**
 * 140 (current ESR) is the first Firefox that understands
 * `data_collection_permissions`; it also has scripting.registerContentScripts
 * with `world: "MAIN"` (128+), used for ChannelBridge. Firefox for Android
 * got data_collection_permissions in 142.
 */
export const GECKO_MIN_VERSION = "140.0"
export const GECKO_ANDROID_MIN_VERSION = "142.0"
/**
 * Declared to AMO (Firefox's built-in data consent): the login form sends the
 * account email/password, and the channels the user saves (names, avatars,
 * URLs taken from YouTube pages) are stored on the Nestfeed API.
 */
export const GECKO_DATA_COLLECTION = {
  required: ["authenticationInfo", "personallyIdentifyingInfo", "websiteContent"]
}

/** Manifest keys/permissions a browser doesn't implement (they only cause warnings). */
const UNSUPPORTED_PERMISSIONS: Partial<Record<Target, string[]>> = {
  firefox: ["sidePanel"],
  safari: ["sidePanel"]
}

const withoutPermissions = (permissions: unknown, drop: string[] = []) =>
  Array.isArray(permissions) ? permissions.filter((p) => !drop.includes(p)) : permissions

/** Plasmo emits one web_accessible_resources entry per content script, often identical. */
function dedupeWebAccessibleResources(resources: unknown) {
  if (!Array.isArray(resources)) return resources
  const seen = new Set<string>()
  return resources.filter((entry) => {
    const key = JSON.stringify(entry)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function patchManifest(target: Target, manifest: Manifest, version: string): Manifest {
  const m: Manifest = structuredClone(manifest)
  m.version = version
  m.description = DESCRIPTION
  m.default_locale = DEFAULT_LOCALE
  if (m.permissions) m.permissions = withoutPermissions(m.permissions, UNSUPPORTED_PERMISSIONS[target])
  if (m.web_accessible_resources)
    m.web_accessible_resources = dedupeWebAccessibleResources(m.web_accessible_resources)

  switch (target) {
    case "chrome":
      m.name = NAME
      if (m.action) delete m.action.default_popup
      break
    case "firefox":
      m.name = NAME
      m.icons = BRAND_ICONS
      m.browser_action = {
        ...(m.browser_action ?? {}),
        default_title: NAME,
        default_icon: BRAND_ICONS
      }
      delete m.browser_action.default_popup
      m.sidebar_action = {
        default_panel: "sidepanel.html",
        default_title: NAME,
        default_icon: BRAND_ICONS
      }
      // MV3-only / Chrome-only keys Plasmo copies from package.json.
      delete m.side_panel
      delete m.externally_connectable
      m.browser_specific_settings = {
        ...(m.browser_specific_settings ?? {}),
        gecko: {
          ...(m.browser_specific_settings?.gecko ?? {}),
          id: GECKO_ID,
          strict_min_version: GECKO_MIN_VERSION,
          data_collection_permissions: GECKO_DATA_COLLECTION
        },
        gecko_android: {
          ...(m.browser_specific_settings?.gecko_android ?? {}),
          strict_min_version: GECKO_ANDROID_MIN_VERSION
        }
      }
      break
    case "safari":
      m.name = SAFARI_NAME
      delete m.side_panel
      m.action = { ...(m.action ?? {}), default_popup: "popup.html" }
      break
  }
  return m
}

/**
 * Safari has no side panel, so the panel ships as the toolbar popup. A popup
 * is sized from its content, and the panel's layout fills the viewport
 * (h-screen), which would collapse it: pin a panel-like size on desktop
 * (macOS popovers), and fill the sheet on touch devices (iOS/iPadOS).
 */
export const SAFARI_POPUP_STYLE = `<style id="nestfeed-popup">
html{width:380px;height:600px}
body{width:100%;height:100%;margin:0;overflow:hidden}
@media (pointer:coarse){html{width:100%;height:100%}}
</style>`

export function toSafariPopupHtml(html: string) {
  if (html.includes('id="nestfeed-popup"')) return html
  return html.includes("</head>")
    ? html.replace("</head>", `${SAFARI_POPUP_STYLE}</head>`)
    : `${SAFARI_POPUP_STYLE}${html}`
}

if (import.meta.main) {
  const target = process.argv[2] as Target
  if (!(target in BUILD_DIRS)) {
    console.error(`Usage: bun scripts/patch-manifest.ts <${Object.keys(BUILD_DIRS).join("|")}>`)
    process.exit(1)
  }
  const dir = BUILD_DIRS[target]
  const file = join(dir, "manifest.json")
  const manifest = await Bun.file(file).json()
  await Bun.write(file, JSON.stringify(patchManifest(target, manifest, pkg.version), null, 2))
  if (BRAND_TARGETS.includes(target)) {
    mkdirSync(join(dir, "icons"), { recursive: true })
    for (const size of BRAND_ICON_SIZES)
      copyFileSync(
        join(import.meta.dir, `../assets/brand/nestfeed/icon${size}.png`),
        join(dir, BRAND_ICONS[String(size)])
      )
  }
  if (target === "safari") {
    const panel = readFileSync(join(dir, "sidepanel.html"), "utf8")
    writeFileSync(join(dir, "popup.html"), toSafariPopupHtml(panel))
  }
  console.log(`Patched ${file} (${target}, v${pkg.version})`)
}
