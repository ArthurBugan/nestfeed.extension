import { afterEach, describe, expect, it } from "bun:test"

import { FEED_OPEN_ATTR, setPageCovered } from "@/components/content/group-feed/page-cover"

describe("page cover", () => {
  afterEach(() => setPageCovered(false))

  it("hides YouTube's page content while the feed is open and restores it", () => {
    setPageCovered(true)
    expect(document.documentElement.hasAttribute(FEED_OPEN_ATTR)).toBe(true)
    expect(document.getElementById("nestfeed-feed-open-style")?.textContent).toContain(
      "ytd-page-manager { visibility: hidden"
    )
    setPageCovered(false)
    expect(document.documentElement.hasAttribute(FEED_OPEN_ATTR)).toBe(false)
  })

  it("injects the style only once", () => {
    setPageCovered(true)
    setPageCovered(true)
    expect(document.querySelectorAll("#nestfeed-feed-open-style").length).toBe(1)
  })
})
