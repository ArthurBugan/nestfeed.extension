/** Copies the Safari build into the Xcode project's iOS extension resources. */
import { cpSync, existsSync, mkdirSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"

const srcDir = join(import.meta.dir, "../build/safari-mv3-prod")
const destDirs = [
  join(homedir(), "Documents/groupify/safari-extension/groupify/iOS (Extension)/Resources")
]

for (const destDir of destDirs) {
  if (!existsSync(dirname(destDir))) {
    console.log(`Skipped (parent not found): ${dirname(destDir)}`)
    continue
  }
  if (!existsSync(destDir)) {
    mkdirSync(destDir, { recursive: true })
    console.log(`Created: ${destDir}`)
  }
  cpSync(srcDir, destDir, { recursive: true })
  console.log(`Copied to: ${destDir}`)
}
