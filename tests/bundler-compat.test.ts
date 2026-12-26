import { describe, expect, it } from "bun:test"
import { Glob } from "bun"

const ROOT = new URL("..", import.meta.url).pathname

async function sources() {
  const files: { path: string; text: string }[] = []
  for (const pattern of ["src/**/*.{ts,tsx}", "hooks/**/*.{ts,tsx}"]) {
    for await (const path of new Glob(pattern).scan(ROOT)) {
      files.push({ path, text: await Bun.file(ROOT + path).text() })
    }
  }
  return files
}

describe("Plasmo/Parcel compatibility", () => {
  // zod 4 re-exports its namespace as `z`; Parcel's dev runtime resolves
  // `import { z } from "zod"` to a namespace object without `string()` etc.
  it('imports zod as a namespace (`import * as z from "zod"`)', async () => {
    const offenders = (await sources())
      .filter((f) => /import\s*\{[^}]*\bz\b[^}]*\}\s*from\s*["']zod["']/.test(f.text))
      .map((f) => f.path)
    expect(offenders).toEqual([])
  })

  it("uses a 16px rem base so pages match the website scale", async () => {
    const config = await Bun.file(ROOT + "postcss.config.js").text()
    expect(config).toMatch(/baseValue:\s*16\b/)
  })
})
