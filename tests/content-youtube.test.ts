import { describe, expect, it } from "bun:test";
import { getChannelHref } from "@/components/content/lib/channel-url";
import { getIconUrl } from "@/components/content/lib/icons";
import { toShadowCss } from "@/components/content/lib/shadow-style";
import {
	findChannelIdInPageData,
	getChannelInfo,
	getPageKind,
	getVideoId,
	isSameChannel,
	parseChannelIdentity,
	readChannelFromScope,
} from "@/components/content/lib/youtube";

const UC = "UC_x5XG1OV2P6uZZ5FSM9Ttw";
const OTHER_UC = "UCBR8-60-B28hp2BmDPdntcQ";

const loc = (path: string) => {
	const url = new URL(path, "https://www.youtube.com");
	return { pathname: url.pathname, search: url.search };
};

function scope(html: string) {
	const el = document.createElement("div");
	el.innerHTML = html;
	return el;
}

describe("getPageKind / getVideoId", () => {
	it("detects watch pages only when a video id is present", () => {
		expect(getPageKind(loc("/watch?v=abc123"))).toBe("watch");
		expect(getPageKind(loc("/watch"))).toBe("other");
		expect(getVideoId(loc("/watch?v=abc123&t=10"))).toBe("abc123");
	});

	it("detects shorts", () => {
		expect(getPageKind(loc("/shorts/xyz789"))).toBe("shorts");
		expect(getVideoId(loc("/shorts/xyz789"))).toBe("xyz789");
	});

	it("treats everything else as other", () => {
		expect(getPageKind(loc("/"))).toBe("other");
		expect(getPageKind(loc("/@somebody"))).toBe("other");
		expect(getVideoId(loc("/feed/subscriptions"))).toBeNull();
	});
});

describe("parseChannelIdentity", () => {
	it("extracts UC ids from any stored format", () => {
		for (const value of [UC, `/channel/${UC}`, `https://www.youtube.com/channel/${UC}/videos`]) {
			expect(parseChannelIdentity(value)).toEqual({ ucId: UC, handle: null });
		}
	});

	it("extracts and lower-cases handles", () => {
		for (const value of ["@SomeOne", "/@SomeOne", "https://youtube.com/@SomeOne/videos?x=1"]) {
			expect(parseChannelIdentity(value)).toEqual({ ucId: null, handle: "@someone" });
		}
	});

	it("decodes percent-encoded handles", () => {
		expect(parseChannelIdentity("/@%C3%A9t%C3%A9").handle).toBe("@été");
	});

	it("returns an empty identity for unrelated values", () => {
		expect(parseChannelIdentity("")).toEqual({ ucId: null, handle: null });
		expect(parseChannelIdentity(undefined)).toEqual({ ucId: null, handle: null });
		expect(parseChannelIdentity("https://example.com")).toEqual({ ucId: null, handle: null });
	});
});

describe("isSameChannel", () => {
	it("matches by UC id or handle", () => {
		expect(isSameChannel({ ucId: UC, handle: null }, [`/channel/${UC}`])).toBe(true);
		expect(isSameChannel({ ucId: null, handle: "@abc" }, ["@ABC"])).toBe(true);
		expect(isSameChannel({ ucId: UC, handle: "@abc" }, [undefined, "/@abc"])).toBe(true);
	});

	it("does not treat a handle prefix as the same channel", () => {
		expect(isSameChannel({ ucId: null, handle: "@abc" }, ["@abcdef"])).toBe(false);
	});

	it("does not match different ids or incomparable formats", () => {
		expect(isSameChannel({ ucId: UC, handle: null }, [OTHER_UC])).toBe(false);
		expect(isSameChannel({ ucId: UC, handle: null }, ["@abc"])).toBe(false);
		expect(isSameChannel({ ucId: null, handle: null }, [UC])).toBe(false);
	});
});

describe("readChannelFromScope", () => {
	it("reads the watch-page owner row", () => {
		const owner = scope(`
			<ytd-video-owner-renderer>
				<a id="avatar" href="/@Creator"><img src="https://yt3.ggpht.com/avatar.jpg"></a>
				<div id="upload-info"><ytd-channel-name><a href="/@Creator"> Creator Name </a></ytd-channel-name></div>
			</ytd-video-owner-renderer>
		`);
		const info = readChannelFromScope(owner);
		expect(info.handle).toBe("@creator");
		expect(info.channelId).toBe("@creator");
		expect(info.channelName).toBe("Creator Name");
		expect(info.thumbnail).toBe("https://yt3.ggpht.com/avatar.jpg");
	});

	it("prefers a UC id from the link and skips placeholder images", () => {
		const bar = scope(`
			<img src="data:image/gif;base64,R0lGOD">
			<img src="https://yt3.ggpht.com/real.jpg">
			<a href="/channel/${UC}">Channel</a>
		`);
		const info = readChannelFromScope(bar);
		expect(info.ucId).toBe(UC);
		expect(info.channelId).toBe(UC);
		expect(info.thumbnail).toBe("https://yt3.ggpht.com/real.jpg");
		expect(info.channelName).toBe("Channel");
	});

	it("ignores names that are really metadata lines", () => {
		const el = scope(`<a href="/@x">1.2M subscribers • 300 videos</a>`);
		expect(readChannelFromScope(el).channelName).toBe("");
	});
});

describe("findChannelIdInPageData / getChannelInfo", () => {
	function withScript(text: string, run: () => void) {
		const script = document.createElement("script");
		script.type = "application/json";
		script.textContent = text;
		document.body.appendChild(script);
		try {
			run();
		} finally {
			script.remove();
		}
	}

	it("uses the server-rendered id only for the matching video", () => {
		withScript(
			`var ytInitialPlayerResponse = {"videoDetails":{"videoId":"vid1","title":"t","channelId":"${UC}"}};`,
			() => {
				expect(findChannelIdInPageData("vid1")).toBe(UC);
				// After SPA navigation the script still describes vid1: no stale id.
				expect(findChannelIdInPageData("vid2")).toBeNull();
			},
		);
	});

	it("fills the UC id from page data when the DOM only has a handle", () => {
		withScript(
			`{"videoDetails":{"videoId":"vid3","title":"t","channelId":"${OTHER_UC}"}}`,
			() => {
				const info = getChannelInfo(
					scope(`<a href="/@someone">Someone</a>`),
					loc("/watch?v=vid3"),
				);
				expect(info.ucId).toBe(OTHER_UC);
				expect(info.handle).toBe("@someone");
				expect(info.channelId).toBe(OTHER_UC);
			},
		);
	});
});

describe("getChannelHref", () => {
	it("links YouTube channels to same-origin channel pages", () => {
		expect(getChannelHref({ contentType: "youtube", url: UC, channelId: UC })).toEqual({
			href: `https://www.youtube.com/channel/${UC}`,
			external: false,
		});
		expect(getChannelHref({ contentType: undefined, url: "@Someone", channelId: "@Someone" })).toEqual({
			href: "https://www.youtube.com/@someone",
			external: false,
		});
	});

	it("opens other content types externally", () => {
		expect(getChannelHref({ contentType: "website", url: "example.com", channelId: "x" })).toEqual({
			href: "https://example.com",
			external: true,
		});
	});
});

describe("getIconUrl", () => {
	it("builds Iconify URLs and passes the theme colour", () => {
		expect(getIconUrl("lucide:music")).toBe("https://api.iconify.design/lucide/music.svg");
		expect(getIconUrl("lucide:music", "#f1f1f1")).toBe(
			"https://api.iconify.design/lucide/music.svg?color=%23f1f1f1",
		);
	});

	it("falls back to the default icon and keeps absolute URLs", () => {
		expect(getIconUrl(undefined)).toBe("https://api.iconify.design/lucide/folder-kanban.svg");
		expect(getIconUrl("https://cdn.example/icon.svg")).toBe("https://cdn.example/icon.svg");
	});
});

describe("toShadowCss", () => {
	it("exposes :root tokens to the shadow host", () => {
		const css = toShadowCss(":root { --primary: green; }\n:root, :host { --spacing: 0.25rem; }");
		expect(css).toContain(":root, :host { --primary: green; }");
		expect(css).not.toContain(":root, :host, :host");
	});

	it("pins the content scale and optional host display", () => {
		const css = toShadowCss("", { hostDisplay: "block" });
		expect(css).toContain("--spacing: 4px");
		expect(css).toContain(":host { display: block; }");
	});
});
