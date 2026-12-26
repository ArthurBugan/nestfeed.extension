import { describe, expect, it } from "bun:test"

import { propertyFallbacks, toShadowCss } from "@/components/content/lib/shadow-style"

const css = `
:root { --primary: red; }
@property --tw-shadow { syntax: "*"; inherits: false; initial-value: 0 0 #0000; }
@property --tw-translate-x { syntax: "*"; inherits: false; initial-value: 0; }
@property --tw-ring-inset { syntax: "*"; inherits: false; }
`

describe("shadow style", () => {
  it("re-declares @property initial values as plain custom properties", () => {
    const out = propertyFallbacks(css)
    expect(out).toContain("--tw-shadow: 0 0 #0000;")
    expect(out).toContain("--tw-translate-x: 0;")
    expect(out).not.toContain("--tw-ring-inset")
    expect(out).toContain(":host, *, ::before, ::after, ::backdrop")
  })

  it("returns nothing when there are no registered properties", () => {
    expect(propertyFallbacks(":root{--a:1}")).toBe("")
  })

  it("scopes :root tokens to :host and appends fallbacks", () => {
    const out = toShadowCss(css)
    expect(out).toContain(":root, :host { --primary: red; }")
    expect(out).toContain("--tw-shadow: 0 0 #0000;")
  })
})
