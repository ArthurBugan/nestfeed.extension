import { describe, expect, it } from "bun:test";
import {
	HIDDEN_ATTR,
	applyFeedFilter,
	ensureHiddenStyle,
	readCardChannel,
	restoreAll,
} from "@/components/content/feed-filter/dom";
import {
	buildGroupMatcher,
	collectGroupChannels,
	extractHandleMap,
	findGroupNode,
	getFeedPage,
	matchesGroup,
	needsHandleResolution,
	readSelection,
	writeSelection,
} from "@/components/content/feed-filter/match";
import { buildGroupTree } from "@/components/content/lib/group-tree";
import type { Channel, Group } from "@/hooks/useQuery/useGroups";

const LOFI = "UCSJ4gkVC6NrvII8umztf0Ow";
const KURZ = "UCsXVk37bltHxD1rDPwtNM8Q";
const VERI = "UCHnyfMqiRRG1u-2MsSQLbXA";

const channel = (name: string, channelId: string, over: Partial<Channel> = {}): Channel => ({
	id: channelId,
	name,
	channelId,
	createdAt: 0,
	updatedAt: 0,
	...over,
});

describe("getFeedPage", () => {
	it("recognises filterable pages", () => {
		expect(getFeedPage({ pathname: "/feed/subscriptions" })).toBe("subscriptions");
		expect(getFeedPage({ pathname: "/" })).toBe("home");
		expect(getFeedPage({ pathname: "/results" })).toBe("search");
		expect(getFeedPage({ pathname: "/watch" })).toBeNull();
		expect(getFeedPage({ pathname: "/@lofigirl/videos" })).toBeNull();
	});
});

describe("group matcher", () => {
	const matcher = buildGroupMatcher([
		channel("Lofi Girl", LOFI, { contentType: "youtube" }),
		channel("Kurzgesagt – In a Nutshell", KURZ),
		channel("Jazz Channel", "@Jazz"),
		channel("Anime", "GR1", { contentType: "crunchyroll" }),
	]);

	it("indexes ids, handles and names, skipping other platforms", () => {
		expect([...matcher.ucIds]).toEqual([LOFI, KURZ]);
		expect([...matcher.handles]).toEqual(["@jazz"]);
		expect(matcher.names.has("anime")).toBe(false);
	});

	it("matches by UC id, handle, resolved handle and name", () => {
		expect(matchesGroup({ ucId: LOFI, handle: null, name: "" }, matcher)).toBe(true);
		expect(matchesGroup({ ucId: null, handle: "@jazz", name: "" }, matcher)).toBe(true);
		expect(matchesGroup({ ucId: null, handle: "@lofigirl", name: "" }, matcher)).toBe(false);
		expect(
			matchesGroup({ ucId: null, handle: "@lofigirl", name: "" }, matcher, new Map([["@lofigirl", LOFI]])),
		).toBe(true);
		expect(matchesGroup({ ucId: null, handle: "@kurz", name: "  kurzgesagt –  in a nutshell " }, matcher)).toBe(true);
		expect(matchesGroup({ ucId: VERI, handle: null, name: "Veritasium" }, matcher)).toBe(false);
		// Prefix handles must not match ("@jazz" vs "@jazzy").
		expect(matchesGroup({ ucId: null, handle: "@jazzy", name: "" }, matcher)).toBe(false);
	});

	it("only asks to resolve handles that could change the result", () => {
		const map = new Map<string, string>();
		expect(needsHandleResolution({ ucId: null, handle: "@lofigirl", name: "x" }, matcher, map)).toBe(true);
		expect(needsHandleResolution({ ucId: null, handle: "@jazz", name: "x" }, matcher, map)).toBe(false);
		expect(needsHandleResolution({ ucId: VERI, handle: null, name: "x" }, matcher, map)).toBe(false);
		map.set("@lofigirl", LOFI);
		expect(needsHandleResolution({ ucId: null, handle: "@lofigirl", name: "x" }, matcher, map)).toBe(false);
		expect(
			needsHandleResolution({ ucId: null, handle: "@x", name: "" }, buildGroupMatcher([channel("J", "@j")]), new Map()),
		).toBe(false);
	});
});

describe("group tree helpers", () => {
	const now = "2026-01-01";
	const g = (id: string, parentId: string | null, channels: Channel[]): Group => ({
		id,
		name: id,
		parentId,
		channels,
		channelCount: channels.length,
		createdAt: now,
		updatedAt: now,
	});
	const tree = buildGroupTree([
		g("g1", null, [channel("Lofi Girl", LOFI)]),
		g("g2", "g1", [channel("Jazz", "@jazz")]),
		g("g3", null, [channel("Veritasium", VERI)]),
	]);

	it("finds nested groups and collects subgroup channels", () => {
		expect(findGroupNode(tree, "g2")?.name).toBe("g2");
		expect(findGroupNode(tree, "nope")).toBeNull();
		expect(collectGroupChannels(findGroupNode(tree, "g1")).map((c) => c.channelId)).toEqual([LOFI, "@jazz"]);
		expect(collectGroupChannels(null)).toEqual([]);
	});
});

describe("extractHandleMap", () => {
	it("reads handle/UC pairs from ytInitialData in either key order", () => {
		const text = `var ytInitialData = {"browseEndpoint":{"browseId":"${LOFI}","canonicalBaseUrl":"/@LofiGirl"}},{"canonicalBaseUrl":"/@kurzgesagt","browseId":"${KURZ}"},{"browseId":"FEwhat_to_watch"}`;
		const map = extractHandleMap(text);
		expect(Object.fromEntries(map)).toEqual({ "@lofigirl": LOFI, "@kurzgesagt": KURZ });
	});

	it("decodes percent-encoded handles", () => {
		const map = extractHandleMap(`"browseId":"${VERI}","canonicalBaseUrl":"/@%E3%81%82"`);
		expect(map.get("@あ")).toBe(VERI);
	});
});

describe("selection persistence", () => {
	it("stores the selected group per page", () => {
		writeSelection("home", "g1");
		writeSelection("subscriptions", "g3");
		expect(readSelection("home")).toBe("g1");
		expect(readSelection("subscriptions")).toBe("g3");
		writeSelection("home", null);
		expect(readSelection("home")).toBeNull();
		expect(readSelection("search")).toBeNull();
	});
});

/* ------------------------------ DOM fixtures ------------------------------ */

const richItem = (href: string, name: string) => `
<ytd-rich-item-renderer>
  <yt-lockup-view-model>
    <a href="/watch?v=abc"><img src="x.jpg"></a>
    <a class="avatar" href="${href}"><img src="a.jpg"></a>
    <h3><a href="/watch?v=abc">Video title</a></h3>
    <a class="yt-core-attributed-string__link" href="${href}"> ${name} </a>
  </yt-lockup-view-model>
</ytd-rich-item-renderer>`;

function feed() {
	const root = document.createElement("div");
	root.innerHTML = `
	<div id="contents">
		${richItem(`/channel/${LOFI}`, "Lofi Girl")}
		${richItem("/@veritasium", "Veritasium")}
		${richItem("/@kurzgesagt", "Kurzgesagt – In a Nutshell")}
		<ytd-rich-item-renderer><ytd-ad-slot-renderer>Ad</ytd-ad-slot-renderer></ytd-rich-item-renderer>
		<ytd-rich-section-renderer>
			<ytd-rich-shelf-renderer>${richItem(`/channel/${LOFI}`, "Lofi Girl")}</ytd-rich-shelf-renderer>
		</ytd-rich-section-renderer>
		<ytd-video-renderer>
			<a id="thumbnail" href="/watch?v=zzz"></a>
			<ytd-channel-name><a href="https://www.youtube.com/@jazz">Jazz Channel</a></ytd-channel-name>
		</ytd-video-renderer>
	</div>`;
	document.body.appendChild(root);
	return root;
}

describe("readCardChannel", () => {
	it("reads the channel link and name from different card layouts", () => {
		const root = feed();
		const cards = root.querySelectorAll("ytd-rich-item-renderer, ytd-video-renderer");
		expect(readCardChannel(cards[0])).toEqual({ ucId: LOFI, handle: null, name: "Lofi Girl" });
		expect(readCardChannel(cards[1])).toEqual({ ucId: null, handle: "@veritasium", name: "Veritasium" });
		expect(readCardChannel(cards[3])).toBeNull();
		expect(readCardChannel(cards[5])).toEqual({ ucId: null, handle: "@jazz", name: "Jazz Channel" });
		root.remove();
	});
});

describe("applyFeedFilter / restoreAll", () => {
	it("hides non-matching cards, ads and shelves, then restores everything", () => {
		const root = feed();
		ensureHiddenStyle();
		ensureHiddenStyle();
		expect(document.querySelectorAll("#nestfeed-feed-filter-style")).toHaveLength(1);

		const matcher = buildGroupMatcher([channel("Lofi Girl", LOFI), channel("Kurzgesagt – In a Nutshell", KURZ)]);
		const result = applyFeedFilter(root, (c) => matchesGroup(c, matcher));
		// Veritasium + ad + Jazz video cards, plus the shelf section.
		expect(result).toEqual({ hidden: 4, total: 5 });

		const visible = [...root.querySelectorAll("ytd-rich-item-renderer, ytd-video-renderer")]
			.filter((el) => !el.closest(`[${HIDDEN_ATTR}]`))
			.map((el) => readCardChannel(el)?.name);
		expect(visible).toEqual(["Lofi Girl", "Kurzgesagt – In a Nutshell"]);

		// Idempotent, and picks up lazily appended cards.
		root.querySelector("#contents")?.insertAdjacentHTML("beforeend", richItem(`/channel/${KURZ}`, "K"));
		root.querySelector("#contents")?.insertAdjacentHTML("beforeend", richItem(`/channel/${VERI}`, "V"));
		expect(applyFeedFilter(root, (c) => matchesGroup(c, matcher))).toEqual({ hidden: 5, total: 7 });

		restoreAll(root);
		expect(root.querySelectorAll(`[${HIDDEN_ATTR}]`)).toHaveLength(0);
		root.remove();
	});
});
