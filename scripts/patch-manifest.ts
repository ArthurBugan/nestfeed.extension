/**
 * Post-build manifest tweaks per browser target.
 *
 *   bun scripts/patch-manifest.ts chrome|firefox|safari
 *
 * The version always comes from package.json.
 */
import { copyFileSync } from "node:fs"
import { join } from "node:path"

import pkg from "../package.json"

export type Target = "chrome" | "firefox" | "safari"

const BUILD_DIRS: Record<Target, string> = {
  chrome: "build/chrome-mv3-prod",
  firefox: "build/firefox-mv2-prod",
  safari: "build/safari-mv3-prod"
}

const NAME = "Nestfeed Youtube Organize"
const SAFARI_NAME = "Nestfeed YT Organize"

type Manifest = Record<string, any>

export function patchManifest(target: Target, manifest: Manifest, version: string): Manifest {
  const m: Manifest = structuredClone(manifest)
  m.version = version

  switch (target) {
    case "chrome":
      m.name = NAME
      if (m.action) delete m.action.default_popup
      break
    case "firefox":
      m.name = NAME
      m.sidebar_action = { default_panel: "sidepanel.html" }
      m.browser_action = { ...(m.browser_action ?? {}), default_title: NAME }
      delete m.browser_action.default_popup
      break
    case "safari":
      m.name = SAFARI_NAME
      delete m.side_panel
      m.action = { ...(m.action ?? {}), default_popup: "popup.html" }
      break
  }
  return m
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
  if (target === "safari") copyFileSync(join(dir, "sidepanel.html"), join(dir, "popup.html"))
  console.log(`Patched ${file} (${target}, v${pkg.version})`)
}
