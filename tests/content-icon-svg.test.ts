import { afterEach, describe, expect, it } from "bun:test";

import { fetchIconSvg, getIconSvgCached } from "@/background/icons";
import { FALLBACK_ICON_SVG, loadIconElement, sanitizeSvg, setIconLoader } from "@/components/content/lib/icon-svg";

const ok = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1h2"/></svg>';

describe("sanitizeSvg", () => {
	it("returns an inert sized svg element", () => {
		const svg = sanitizeSvg(ok)!;
		expect(svg.localName).toBe("svg");
		expect(svg.getAttribute("width")).toBe("100%");
		expect(svg.querySelector("path")).toBeTruthy();
	});

	it("strips scripts, event handlers and external references", () => {
		const svg = sanitizeSvg(
			'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="x()"><script>x()</script><foreignObject><div/></foreignObject><use xlink:href="https://evil/x.svg#a"/><a href="javascript:x()"><path onclick="x()" d="M0 0"/></a></svg>',
		)!;
		expect(svg.getAttribute("onload")).toBeNull();
		expect(svg.querySelector("script")).toBeNull();
		expect(svg.querySelector("foreignObject")).toBeNull();
		expect(svg.querySelector("use")?.getAttribute("xlink:href") ?? null).toBeNull();
		expect(svg.querySelector("a")?.getAttribute("href") ?? null).toBeNull();
		expect(svg.querySelector("path")?.getAttribute("onclick")).toBeNull();
	});

	it("parses the bundled fallback icon", () => {
		expect(sanitizeSvg(FALLBACK_ICON_SVG)?.querySelector("path")).toBeTruthy();
	});

	it("rejects non-svg markup", () => {
		expect(sanitizeSvg("<html><body>404</body></html>")).toBeNull();
		expect(sanitizeSvg("not xml")).toBeNull();
	});
});

describe("loadIconElement", () => {
	afterEach(() => setIconLoader(null));

	it("loads each URL once and returns fresh elements", async () => {
		let calls = 0;
		setIconLoader(async () => {
			calls++;
			return ok;
		});
		const a = await loadIconElement("https://api.iconify.design/lucide/music.svg");
		const b = await loadIconElement("https://api.iconify.design/lucide/music.svg");
		expect(calls).toBe(1);
		expect(a).not.toBe(b);
	});

	it("returns null when the loader fails", async () => {
		setIconLoader(async () => null);
		expect(await loadIconElement("https://api.iconify.design/x/y.svg")).toBeNull();
	});
});

describe("fetchIconSvg (background)", () => {
	const res = (body: string, status = 200) => Promise.resolve(new Response(body, { status }));

	it("returns svg markup for https icon URLs", async () => {
		expect(await fetchIconSvg("https://api.iconify.design/a/b.svg", () => res(ok))).toEqual({ ok: true, svg: ok });
	});

	it("refuses non-https URLs, errors, non-svg and oversized bodies", async () => {
		expect(await fetchIconSvg("http://x/a.svg", () => res(ok))).toEqual({ ok: false });
		expect(await fetchIconSvg("https://x/a.svg", () => res(ok, 404))).toEqual({ ok: false });
		expect(await fetchIconSvg("https://x/a.svg", () => res("<html/>"))).toEqual({ ok: false });
		expect(await fetchIconSvg("https://x/a.svg", () => res(`<svg>${"a".repeat(70_000)}</svg>`))).toEqual({ ok: false });
		expect(await fetchIconSvg("https://x/a.svg", () => Promise.reject(new TypeError("net")))).toEqual({ ok: false });
	});
});

describe("getIconSvgCached (background)", () => {
	it("fetches an icon once and serves it from chrome.storage afterwards", async () => {
		let calls = 0;
		const fetcher = () => {
			calls++;
			return Promise.resolve(new Response(ok));
		};
		const url = "https://api.iconify.design/lucide/cache-test.svg";
		expect(await getIconSvgCached(url, fetcher)).toEqual({ ok: true, svg: ok });
		expect(await getIconSvgCached(url, fetcher)).toEqual({ ok: true, svg: ok });
		expect(calls).toBe(1);
	});
});
