/**
 * Builds everything needed to submit a new version to Firefox Add-ons (AMO):
 *
 *   bun run release:firefox
 *
 * 1. Production Firefox build (build/firefox-mv2-prod, manifest patched).
 * 2. web-ext lint: fails on errors (warnings are printed).
 * 3. build/nestfeed-firefox-<version>.zip: the file to upload.
 * 4. build/nestfeed-source-<version>.zip: the source code AMO asks for when
 *    the code is bundled/minified (git HEAD; build steps are in README.md).
 */
import { $ } from "bun"

import pkg from "../package.json"

const SOURCE_DIR = "build/firefox-mv2-prod"
const ARTIFACTS_DIR = "build"
const addonZip = `nestfeed-firefox-${pkg.version}.zip`
const sourceZip = `${ARTIFACTS_DIR}/nestfeed-source-${pkg.version}.zip`

console.log(`\n▸ Building Firefox v${pkg.version}`)
await $`bun run build:firefox`

console.log("\n▸ Linting with web-ext")
const lint = await $`bunx web-ext lint --source-dir ${SOURCE_DIR} --output json`.nothrow().quiet()
const report = JSON.parse(lint.stdout.toString())
for (const e of report.errors) console.error(`  ERROR ${e.code}: ${e.message} (${e.file ?? ""})`)
console.log(
  `  ${report.summary.errors} errors, ${report.summary.warnings} warnings, ${report.summary.notices} notices`
)
if (report.summary.errors > 0) process.exit(1)

console.log("\n▸ Packaging")
await $`bunx web-ext build --source-dir ${SOURCE_DIR} --artifacts-dir ${ARTIFACTS_DIR} --filename ${addonZip} --overwrite-dest`.quiet()

const dirty = (await $`git status --porcelain`.text()).trim()
if (dirty) console.warn("  ⚠ Uncommitted changes: the source zip only contains committed files (git HEAD).")
await $`git archive --format=zip --output=${sourceZip} HEAD`

console.log(`\n✔ Upload to AMO:  ${ARTIFACTS_DIR}/${addonZip}`)
console.log(`✔ Source code:    ${sourceZip}`)
console.log("  https://addons.mozilla.org/developers/addon/groupify-yt-organize/versions/submit/")
