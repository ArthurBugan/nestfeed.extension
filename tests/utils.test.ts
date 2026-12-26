import { describe, expect, it, spyOn } from "bun:test";
import { cn, getChannelUrl, sleep } from "@/lib/utils";

describe("cn", () => {
	it("joins truthy classes and drops falsy ones", () => {
		expect(cn("a", false, null, undefined, { b: true, c: false }, ["d"])).toBe("a b d");
	});

	it("lets later tailwind classes win conflicts", () => {
		expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
		expect(cn("text-red-500", "text-blue-500")).toBe("text-blue-500");
	});
});

describe("sleep", () => {
	it("resolves after roughly the requested delay", async () => {
		const start = performance.now();
		await sleep(20);
		expect(performance.now() - start).toBeGreaterThanOrEqual(15);
	});
});

describe("getChannelUrl", () => {
	const quiet = () => spyOn(console, "log").mockImplementation(() => {});

	it("returns '#' when url is missing", () => {
		expect(getChannelUrl("youtube", undefined)).toBe("#");
		expect(getChannelUrl("youtube", "")).toBe("#");
	});

	it("builds crunchyroll and youtube URLs", () => {
		const spy = quiet();
		expect(getChannelUrl("anime", "one-piece")).toBe("https://crunchyroll.com/series/one-piece");
		expect(getChannelUrl("youtube", "UC123")).toBe("https://youtube.com/channel/UC123");
		expect(getChannelUrl("youtube", "@handle")).toBe("https://youtube.com/@handle");
		expect(getChannelUrl("youtube", "https://youtube.com/@x")).toBe("https://youtube.com/@x");
		spy.mockRestore();
	});

	it("keeps website URLs with a scheme and adds https otherwise", () => {
		const spy = quiet();
		expect(getChannelUrl("website", "http://a.com")).toBe("http://a.com");
		expect(getChannelUrl("website", "https://a.com/x")).toBe("https://a.com/x");
		expect(getChannelUrl("website", "a.com")).toBe("https://a.com");
		spy.mockRestore();
	});

	it("returns the url unchanged for unknown content types", () => {
		const spy = quiet();
		expect(getChannelUrl(undefined, "raw")).toBe("raw");
		expect(getChannelUrl("podcast", "https://p")).toBe("https://p");
		spy.mockRestore();
	});
});
