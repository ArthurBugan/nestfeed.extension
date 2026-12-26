import { describe, expect, it } from "bun:test";
import { groupDashboardUrl } from "@/components/content/lib/constants";
import {
	createLimiter,
	filterFeedVideos,
	formatRelativeTime,
	formatViewCount,
	getFeedChannels,
	mergeFeedVideos,
	parseGroupFeedHash,
	withGroupFeedHash,
} from "@/components/content/group-feed/feed-utils";
import { FeedParseError, parseChannelFeed, type FeedVideo } from "@/components/content/group-feed/rss";
import { OPEN_GROUP_FEED_EVENT, onOpenGroupFeed, openGroupFeed } from "@/components/content/lib/events";
import type { Channel } from "@/hooks/useQuery/useGroups";

const UC = "UCsBjURrPoezykLs9EqgamOA";

const entry = (id: string, published: string, href: string, views = "100") => `
 <entry>
  <id>yt:video:${id}</id>
  <yt:videoId>${id}</yt:videoId>
  <yt:channelId>${UC}</yt:channelId>
  <title>Title ${id} &amp; more</title>
  <link rel="alternate" href="${href}"/>
  <author><name>Fireship</name><uri>https://www.youtube.com/channel/${UC}</uri></author>
  <published>${published}</published>
  <updated>${published}</updated>
  <media:group>
   <media:title>Title ${id}</media:title>
   <media:thumbnail url="https://i2.ytimg.com/vi/${id}/hqdefault.jpg" width="480" height="360"/>
   <media:community><media:statistics views="${views}"/></media:community>
  </media:group>
 </entry>`;

const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <link rel="self" href="http://www.youtube.com/feeds/videos.xml?channel_id=${UC}"/>
 <id>yt:channel:sBjURrPoezykLs9EqgamOA</id>
 <title>Fireship</title>
 <author><name>Fireship</name><uri>https://www.youtube.com/channel/${UC}</uri></author>
 ${entry("aPqG5OIbiJo", "2026-12-22T20:12:56+00:00", "https://www.youtube.com/watch?v=aPqG5OIbiJo", "2605703")}
 ${entry("short000001", "2026-12-21T10:00:00+00:00", "https://www.youtube.com/shorts/short000001")}
</feed>`;

describe("parseChannelFeed", () => {
	it("parses entries from a YouTube channel feed", () => {
		const videos = parseChannelFeed(FEED, UC);
		expect(videos).toHaveLength(2);
		expect(videos[0]).toEqual({
			videoId: "aPqG5OIbiJo",
			title: "Title aPqG5OIbiJo & more",
			path: "/watch?v=aPqG5OIbiJo",
			isShort: false,
			published: Date.parse("2026-12-22T20:12:56Z"),
			channelId: UC,
			channelName: "Fireship",
			channelKey: UC,
			thumbnail: "https://i.ytimg.com/vi/aPqG5OIbiJo/hqdefault.jpg",
			views: 2605703,
		});
	});

	it("detects Shorts from the alternate link", () => {
		const [, short] = parseChannelFeed(FEED);
		expect(short.isShort).toBe(true);
		expect(short.path).toBe("/shorts/short000001");
	});

	it("returns an empty list for a feed without entries", () => {
		const empty = FEED.replace(/<entry>[\s\S]*<\/entry>/, "");
		expect(parseChannelFeed(empty)).toEqual([]);
	});

	it("rejects HTML error pages and malformed XML", () => {
		expect(() => parseChannelFeed("<html><body>Error 404</body></html>")).toThrow(FeedParseError);
		expect(() => parseChannelFeed("not xml <<")).toThrow(FeedParseError);
	});
});

const channel = (over: Partial<Channel>): Channel => ({
	id: "c",
	name: "Name",
	channelId: "",
	createdAt: 0,
	updatedAt: 0,
	...over,
});

describe("getFeedChannels", () => {
	it("keeps YouTube channels, parses ids and handles, and dedupes", () => {
		const result = getFeedChannels([
			channel({ name: "Fireship", channelId: UC, contentType: "youtube" }),
			channel({ name: "Dup", channelId: `https://www.youtube.com/channel/${UC}` }),
			channel({ name: "Jazz", channelId: "@Jazz" }),
			channel({ name: "Anime", channelId: "GR123", contentType: "crunchyroll" }),
			channel({ name: "Broken", channelId: "nothing" }),
			channel({ name: "From url", channelId: "", url: "https://www.youtube.com/@urlOnly" }),
		]);
		expect(result.map((c) => c.key)).toEqual([UC, "@jazz", "@urlonly"]);
		expect(result[1]).toMatchObject({ ucId: null, handle: "@jazz", name: "Jazz" });
	});
});

const video = (id: string, published: number, over: Partial<FeedVideo> = {}): FeedVideo => ({
	videoId: id,
	title: id,
	path: `/watch?v=${id}`,
	isShort: false,
	published,
	channelId: UC,
	channelName: "x",
	channelKey: "a",
	thumbnail: "",
	views: null,
	...over,
});

describe("mergeFeedVideos / filterFeedVideos", () => {
	it("merges newest first and drops duplicates and missing lists", () => {
		const merged = mergeFeedVideos([[video("a", 1), video("b", 3)], undefined, [video("c", 2), video("b", 3)]]);
		expect(merged.map((v) => v.videoId)).toEqual(["b", "c", "a"]);
	});

	it("filters by kind and channel", () => {
		const list = [
			video("v1", 3, { channelKey: "a" }),
			video("s1", 2, { channelKey: "a", isShort: true }),
			video("v2", 1, { channelKey: "b" }),
		];
		const ids = (f: Parameters<typeof filterFeedVideos>[1]) => filterFeedVideos(list, f).map((v) => v.videoId);
		expect(ids({ kind: "all", channelKey: null })).toEqual(["v1", "s1", "v2"]);
		expect(ids({ kind: "videos", channelKey: null })).toEqual(["v1", "v2"]);
		expect(ids({ kind: "shorts", channelKey: null })).toEqual(["s1"]);
		expect(ids({ kind: "all", channelKey: "b" })).toEqual(["v2"]);
		expect(ids({ kind: "shorts", channelKey: "b" })).toEqual([]);
	});
});

describe("formatting", () => {
	const now = Date.parse("2026-12-26T12:00:00Z");
	it("formats relative times like YouTube", () => {
		expect(formatRelativeTime(now - 30_000, now)).toBe("30 seconds ago");
		expect(formatRelativeTime(now - 3 * 3600_000, now)).toBe("3 hours ago");
		expect(formatRelativeTime(now - 24 * 3600_000, now)).toBe("1 day ago");
		expect(formatRelativeTime(now - 15 * 24 * 3600_000, now)).toBe("2 weeks ago");
		expect(formatRelativeTime(now - 400 * 24 * 3600_000, now)).toBe("1 year ago");
		expect(formatRelativeTime(now + 5000, now)).toBe("0 seconds ago");
		expect(formatRelativeTime(0, now)).toBe("");
	});

	it("formats view counts compactly", () => {
		expect(formatViewCount(2605703)).toBe("2.6M views");
		expect(formatViewCount(1234)).toBe("1.2K views");
		expect(formatViewCount(1)).toBe("1 view");
		expect(formatViewCount(null)).toBe("");
	});
});

describe("deep-link hash", () => {
	it("reads and writes #nestfeed-group", () => {
		expect(parseGroupFeedHash("#nestfeed-group=g1")).toBe("g1");
		expect(parseGroupFeedHash("#t=10&nestfeed-group=abc")).toBe("abc");
		expect(parseGroupFeedHash("")).toBeNull();
		expect(parseGroupFeedHash("#nestfeed-group=")).toBeNull();

		const base = "https://www.youtube.com/feed/subscriptions";
		const opened = withGroupFeedHash(base, "g1");
		expect(opened).toBe(`${base}#nestfeed-group=g1`);
		expect(withGroupFeedHash(opened, null)).toBe(base);
		expect(withGroupFeedHash(`${base}#t=1`, "g2")).toBe(`${base}#t=1&nestfeed-group=g2`);
		expect(withGroupFeedHash(`${base}#t=1&nestfeed-group=g2`, null)).toBe(`${base}#t=1`);
	});
});

describe("createLimiter", () => {
	it("never runs more than the limit at once and keeps results", async () => {
		const run = createLimiter(2);
		let active = 0;
		let peak = 0;
		const task = (value: number) => async () => {
			active += 1;
			peak = Math.max(peak, active);
			await new Promise((r) => setTimeout(r, 5));
			active -= 1;
			if (value === 3) throw new Error("boom");
			return value;
		};
		const results = await Promise.allSettled([1, 2, 3, 4, 5].map((n) => run(task(n))));
		expect(peak).toBe(2);
		expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled", "rejected", "fulfilled", "fulfilled"]);
	});
});

describe("open-group-feed event", () => {
	it("dispatches and receives the group id", () => {
		const received: string[] = [];
		const off = onOpenGroupFeed((id) => received.push(id));
		openGroupFeed("g3");
		document.dispatchEvent(new CustomEvent(OPEN_GROUP_FEED_EVENT, { detail: {} }));
		off();
		openGroupFeed("g4");
		expect(received).toEqual(["g3"]);
	});
});


describe("groupDashboardUrl", () => {
	it("links to the group's own page on nestfeed.app", () => {
		expect(groupDashboardUrl("g1")).toBe("https://nestfeed.app/dashboard/groups/g1")
		expect(groupDashboardUrl("a/b")).toBe("https://nestfeed.app/dashboard/groups/a%2Fb")
	})
})
