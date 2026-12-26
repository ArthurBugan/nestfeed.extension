/**
 * Builds the zip to upload to the Chrome Web Store:
 *
 *   bun run release:chrome
 *
 * 1. Production Chrome build (build/chrome-mv3-prod, manifest patched).
 * 2. Sanity checks on the built manifest (version, MV3, icons, locales).
 * 3. build/nestfeed-chrome-<version>.zip, with manifest.json at the root.
 */
import { existsSync, rmSync } from "node:fs"
import { join } from "node:path"

import { $ } from "bun"

import pkg from "../package.json"

const SOURCE_DIR = "build/chrome-mv3-prod"
const zipPath = `build/nestfeed-chrome-${pkg.version}.zip`

console.log(`\n▸ Building Chrome v${pkg.version}`)
await $`bun run build:chrome`

console.log("\n▸ Checking the manifest")
const manifest = await Bun.file(join(SOURCE_DIR, "manifest.json")).json()
const problems: string[] = []
if (manifest.version !== pkg.version) problems.push(`version ${manifest.version} ≠ ${pkg.version}`)
if (manifest.manifest_version !== 3) problems.push("not Manifest V3")
for (const icon of Object.values<string>(manifest.icons ?? {}))
  if (!existsSync(join(SOURCE_DIR, icon))) problems.push(`missing icon ${icon}`)
if (!existsSync(join(SOURCE_DIR, "_locales", manifest.default_locale ?? "en", "messages.json")))
  problems.push("missing default locale messages")
if (problems.length) {
  for (const p of problems) console.error(`  ✖ ${p}`)
  process.exit(1)
}
console.log(`  MV3 · v${manifest.version} · permissions: ${(manifest.permissions ?? []).join(", ")}`)
console.log(`  hosts: ${(manifest.host_permissions ?? []).join(", ")}`)

console.log("\n▸ Packaging")
rmSync(zipPath, { force: true })
await $`zip -qr -X ${join(process.cwd(), zipPath)} . -x ".*"`.cwd(SOURCE_DIR)

console.log(`\n✔ Upload to the Chrome Web Store: ${zipPath}`)
console.log("  https://chrome.google.com/webstore/devconsole")
