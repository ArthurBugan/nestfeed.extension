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

describe("shared shadow sheet", () => {
  it("parses the stylesheet once and adopts it in every shadow root", async () => {
    const { applyShadowStyle, getShadowSheet } = await import("@/components/content/lib/shadow-style")
    const cssText = ":root { --shared-test: 1; }"
    const sheet = getShadowSheet(cssText, { hostDisplay: "block" })
    expect(getShadowSheet(cssText, { hostDisplay: "block" })).toBe(sheet)
    expect(getShadowSheet(cssText)).not.toBe(sheet)

    const roots = [0, 1].map(() => document.createElement("div").attachShadow({ mode: "open" }))
    for (const root of roots) applyShadowStyle(root, cssText, { hostDisplay: "block", extraCss: ".x{}" })
    for (const root of roots) {
      if (sheet) {
        expect(root.adoptedStyleSheets).toContain(sheet)
        expect(root.querySelectorAll("style").length).toBe(1)
      } else {
        expect(root.querySelector("style")?.textContent).toContain(":root, :host { --shared-test: 1; }")
      }
      expect(root.lastElementChild?.textContent).toBe(".x{}")
    }
  })

  it("falls back to a <style> element when adoption fails", async () => {
    const { applyShadowStyle } = await import("@/components/content/lib/shadow-style")
    const root = document.createElement("div").attachShadow({ mode: "open" })
    Object.defineProperty(root, "adoptedStyleSheets", {
      get: () => [],
      set: () => {
        throw new Error("refused")
      }
    })
    applyShadowStyle(root, ":root { --fallback-test: 1; }", { hostDisplay: "inline-flex" })
    const style = root.querySelector("style")
    expect(style?.textContent).toContain(":root, :host { --fallback-test: 1; }")
    expect(style?.textContent).toContain(":host { display: inline-flex; }")
  })
})
