/** Syncs version and product name from package.json into the Xcode project. */
import { homedir } from "node:os"
import { join } from "node:path"

import pkg from "../package.json"

const NAME = "Groupify YT Organize"

export function updateXcodeProject(content: string, version: string, name = NAME): string {
  return content
    .replace(/MARKETING_VERSION = [0-9.]+;/g, `MARKETING_VERSION = ${version};`)
    .replace(/CURRENT_PROJECT_VERSION = [0-9.]+;/g, `CURRENT_PROJECT_VERSION = ${version};`)
    .replace(/PRODUCT_NAME = [^;]+;/g, `PRODUCT_NAME = "${name}";`)
}

if (import.meta.main) {
  const xcodepath = join(
    homedir(),
    "Documents/groupify/safari-extension/groupify/groupify.xcodeproj/project.pbxproj"
  )
  const file = Bun.file(xcodepath)
  if (!(await file.exists())) {
    console.log(`Skipped (Xcode project not found): ${xcodepath}`)
    process.exit(0)
  }
  await Bun.write(xcodepath, updateXcodeProject(await file.text(), pkg.version))
  console.log(`Updated Xcode project: version=${pkg.version}, name=${NAME}`)
}
