import { beforeEach, describe, expect, it } from "bun:test";
import { buildPlayAllUrl, channelPath, type FeedChannel } from "@/components/content/group-feed/feed-utils";
import { FEED_PREFS_KEY, withGroupPrefs } from "@/components/content/group-feed/feed-prefs";
import type { FeedVideo } from "@/components/content/group-feed/rss";
import {
	countUnread,
	ensureBaselines,
	isNewSince,
	LAST_SEEN_KEY,
	markGroupSeen,
	mergeDigests,
	readLastSeen,
	staleChannels,
	toDigest,
	withBaselines,
	withSeen,
	type DigestMap,
} from "@/components/content/group-feed/seen";
import {
	harvestResumeBars,
	isWatched,
	parsePercentWidth,
	progressOf,
	recordProgress,
	saveProgress,
	videoIdFromHref,
	WATCHED_KEY,
} from "@/components/content/group-feed/watched";
import { readKey, updateKey, watchKey } from "@/components/content/lib/ext-storage";

const video = (id: string, published: number, isShort = false): FeedVideo => ({
	videoId: id,
	title: id,
	path: isShort ? `/shorts/${id}` : `/watch?v=${id}`,
	isShort,
	published,
	channelId: "UC",
	channelName: "C",
	channelKey: "UC",
	thumbnail: "",
	views: null,
});

const channel = (key: string): FeedChannel => ({ key, ucId: key, handle: null, name: key, thumbnail: "" });

beforeEach(async () => {
	await chrome.storage.local.clear();
});

describe("last seen", () => {
	it("isNewSince needs a baseline", () => {
		expect(isNewSince(10, undefined)).toBe(false);
		expect(isNewSince(10, 5)).toBe(true);
		expect(isNewSince(5, 5)).toBe(false);
	});

	it("withSeen never moves backwards and keeps identity when unchanged", () => {
		const map = { g1: 100 };
		expect(withSeen(map, "g1", 50)).toBe(map);
		expect(withSeen(map, "g1", 150)).toEqual({ g1: 150 });
		expect(withSeen(undefined, "g2", 1)).toEqual({ g2: 1 });
	});

	it("withBaselines only fills groups that were never seen", () => {
		const map = { g1: 100 };
		expect(withBaselines(map, ["g1"], 999)).toBe(map);
		expect(withBaselines(map, ["g1", "g2"], 999)).toEqual({ g1: 100, g2: 999 });
	});

	it("persists in chrome.storage.local", async () => {
		await ensureBaselines(["g1", "g2"], 1000);
		await markGroupSeen("g1", 2000);
		await markGroupSeen("g1", 1500);
		await ensureBaselines(["g1"], 5000);
		expect(await readLastSeen()).toEqual({ g1: 2000, g2: 1000 });
		expect((await chrome.storage.local.get(LAST_SEEN_KEY))[LAST_SEEN_KEY]).toEqual({ g1: 2000, g2: 1000 });
	});
});

describe("unread", () => {
	const digests: DigestMap = {
		A: toDigest([video("a1", 300), video("a2", 200), video("s1", 250, true)], 1000),
		B: toDigest([video("a1", 300), video("b1", 100)], 1000),
	};

	it("counts uploads after last seen across channels, without duplicates", () => {
		expect(countUnread(["A", "B"], digests, 150)).toBe(3);
		expect(countUnread(["A", "B"], digests, 50)).toBe(4);
		expect(countUnread(["A", "B"], digests, 300)).toBe(0);
	});

	it("follows the group's remembered kind chip", () => {
		expect(countUnread(["A"], digests, 150, "videos")).toBe(2);
		expect(countUnread(["A"], digests, 150, "shorts")).toBe(1);
	});

	it("is unknown without a baseline or any digest", () => {
		expect(countUnread(["A"], digests, undefined)).toBeNull();
		expect(countUnread(["Z"], digests, 0)).toBeNull();
		expect(countUnread(["A"], undefined, 0)).toBeNull();
	});

	it("staleChannels picks missing and old digests", () => {
		const now = 1000 + 15 * 60 * 1000;
		expect(staleChannels([channel("A"), channel("C")], digests, now).map((c) => c.key)).toEqual(["A", "C"]);
		expect(staleChannels([channel("A"), channel("C")], digests, now - 1).map((c) => c.key)).toEqual(["C"]);
	});

	it("mergeDigests keeps the newest and drops abandoned ones", () => {
		const day = 24 * 3600 * 1000;
		const merged = mergeDigests(
			{ old: { at: 0, v: [] }, A: { at: 20 * day, v: [] } },
			{ A: { at: 19 * day, v: [["x", 1, 0]] }, B: { at: 20 * day, v: [] } },
			20 * day,
		);
		expect(Object.keys(merged).sort()).toEqual(["A", "B"]);
		expect(merged.A.v).toEqual([]);
	});
});

describe("watched", () => {
	it("keeps the highest progress and skips no-op updates", () => {
		const a = recordProgress(undefined, { vid000001: 0.5 }, 1000);
		expect(progressOf(a, "vid000001")).toBe(0.5);
		expect(recordProgress(a, { vid000001: 0.3 }, 2000)).toBe(a);
		const b = recordProgress(a, { vid000001: 0.95 }, 2000);
		expect(isWatched(b, "vid000001")).toBe(true);
		expect(recordProgress(b, { "bad id": 1, vid000002: 0 }, 3000)).toBe(b);
	});

	it("drops the oldest entries over the limit", () => {
		let map = recordProgress(undefined, { vid000001: 0.5 }, 1000);
		map = recordProgress(map, { vid000002: 0.5 }, 2000);
		map = recordProgress(map, { vid000003: 0.5 }, 3000, 2);
		expect(Object.keys(map).sort()).toEqual(["vid000002", "vid000003"]);
	});

	it("saves to storage", async () => {
		await saveProgress({ vid000001: 0.4 });
		await saveProgress({ vid000001: 0.2 });
		expect(progressOf(await readKey(WATCHED_KEY), "vid000001")).toBe(0.4);
	});

	it("parses resume bars and links", () => {
		expect(parsePercentWidth("width: 37%;")).toBe(0.37);
		expect(parsePercentWidth("height: 2px")).toBeNull();
		expect(videoIdFromHref("/watch?v=abcdefghijk&t=10s")).toBe("abcdefghijk");
		expect(videoIdFromHref("/shorts/abcdefghijk")).toBe("abcdefghijk");
		expect(videoIdFromHref("/@channel")).toBeNull();

		document.body.innerHTML = `
			<ytd-rich-item-renderer>
				<a id="thumbnail" href="/watch?v=aaaaaaaaaaa">
					<ytd-thumbnail-overlay-resume-playback-renderer><div id="progress" style="width: 100%;"></div></ytd-thumbnail-overlay-resume-playback-renderer>
				</a>
			</ytd-rich-item-renderer>
			<yt-lockup-view-model>
				<a href="/watch?v=bbbbbbbbbbb"><img></a>
				<div class="ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment" style="width: 42%"></div>
			</yt-lockup-view-model>`;
		expect(harvestResumeBars()).toEqual({ aaaaaaaaaaa: 1, bbbbbbbbbbb: 0.42 });
	});
});

describe("feed prefs", () => {
	it("stores only non-default choices", () => {
		const map = withGroupPrefs(undefined, "g1", { kind: "videos" });
		expect(map).toEqual({ g1: { kind: "videos" } });
		expect(withGroupPrefs(map, "g1", { hideWatched: true })).toEqual({ g1: { kind: "videos", hideWatched: true } });
		expect(withGroupPrefs(map, "g1", { kind: "all" })).toEqual({});
		expect(FEED_PREFS_KEY).toBe("nestfeed:feed-prefs");
	});
});

describe("play all", () => {
	const id = (n: number) => `v${String(n).padStart(10, "0")}`;

	it("builds a watch_videos queue in order, deduped and capped at 50", () => {
		expect(buildPlayAllUrl([])).toBeNull();
		expect(buildPlayAllUrl([id(1), id(2), id(1), "bad"])).toBe(
			`https://www.youtube.com/watch_videos?video_ids=${id(1)},${id(2)}`,
		);
		const url = buildPlayAllUrl(Array.from({ length: 80 }, (_, i) => id(i)));
		expect(new URL(url!).searchParams.get("video_ids")!.split(",")).toHaveLength(50);
	});

	it("links channels by UC id or handle", () => {
		expect(channelPath({ ucId: "UCx", handle: null, key: "UCx" })).toBe("/channel/UCx");
		expect(channelPath({ ucId: null, handle: "@jazz", key: "@jazz" })).toBe("/@jazz");
	});
});

describe("ext-storage", () => {
	it("serializes updates and notifies watchers in the same script", async () => {
		const seen: unknown[] = [];
		const stop = watchKey<number>("k", (v) => seen.push(v));
		await Promise.all([1, 2, 3].map(() => updateKey<number>("k", (prev) => (prev ?? 0) + 1)));
		stop();
		expect(await readKey("k")).toBe(3);
		expect(seen).toEqual([1, 2, 3]);
	});
});
