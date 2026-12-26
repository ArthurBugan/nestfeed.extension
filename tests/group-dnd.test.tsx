import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { channelForDragSource, isLinkDrag } from "@/components/content/sidebar/link-drag";
import {
	CHANNEL_DRAG_MIME,
	GUIDE_DRAG_MIME,
	channelFromPageHtml,
	decodeChannelDrag,
	firstUrl,
	parseYouTubeLink,
	resolveLinkChannel,
} from "@/components/content/lib/youtube-drop";
import { useGroupMoves } from "@/components/dnd/use-group-moves";
import type { Group } from "@/hooks/useQuery/useGroups";
import {
	MAX_NESTING_LEVEL,
	applyGroupMove,
	depthOf,
	displayOrderPayload,
	dropPositionFromPointer,
	invertGroupMove,
	isSelfOrDescendant,
	neighbourMove,
	planGroupMove,
	siblingIds,
	subtreeHeight,
	type GroupMovePlan,
} from "@/lib/group-moves";
import { call, createTestQueryClient, jsonResponse, mockFetch, wrapperFor } from "./helpers";

const g = (id: string, parentId: string | null = null, extra: Partial<Group> = {}): Group => ({
	id,
	name: id.toUpperCase(),
	parentId,
	channelCount: 0,
	createdAt: "",
	updatedAt: "",
	...extra,
});

// a
// ├─ a1
// │  └─ a11
// └─ a2
// b
// c
const tree = [g("a"), g("a1", "a"), g("a11", "a1"), g("a2", "a"), g("b"), g("c")];

const ok = (result: ReturnType<typeof planGroupMove>): GroupMovePlan => {
	if (result.ok === false) throw new Error(`rejected: ${result.reason}`);
	return result.plan;
};

describe("group tree helpers", () => {
	it("lists siblings in list order, treating missing parents as top level", () => {
		expect(siblingIds(tree, null)).toEqual(["a", "b", "c"]);
		expect(siblingIds(tree, "a")).toEqual(["a1", "a2"]);
		expect(siblingIds([g("x", "gone"), g("y")], null)).toEqual(["x", "y"]);
	});

	it("knows descendants, depth and subtree height", () => {
		expect(isSelfOrDescendant(tree, "a", "a11")).toBe(true);
		expect(isSelfOrDescendant(tree, "a", "a")).toBe(true);
		expect(isSelfOrDescendant(tree, "a1", "a2")).toBe(false);
		expect(depthOf(tree, "a11")).toBe(2);
		expect(depthOf(tree, null)).toBe(-1);
		expect(subtreeHeight(tree, "a")).toBe(2);
		expect(subtreeHeight(tree, "b")).toBe(0);
	});

	it("survives parent cycles in bad data", () => {
		const bad = [g("x", "y"), g("y", "x")];
		expect(isSelfOrDescendant(bad, "z", "x")).toBe(false);
		expect(subtreeHeight(bad, "x")).toBeGreaterThanOrEqual(0);
		expect(applyGroupMove(bad, { groupId: "x", fromParentId: null, toParentId: null, siblingIds: ["x"] })).toHaveLength(2);
	});
});

describe("planGroupMove", () => {
	it("reorders among siblings (before / after)", () => {
		expect(ok(planGroupMove(tree, { groupId: "c", targetId: "a", position: "before" }))).toEqual({
			groupId: "c",
			fromParentId: null,
			toParentId: null,
			siblingIds: ["c", "a", "b"],
		});
		expect(ok(planGroupMove(tree, { groupId: "a", targetId: "b", position: "after" })).siblingIds).toEqual(["b", "a", "c"]);
	});

	it("nests inside a group (appended last) and moves across parents", () => {
		const nest = ok(planGroupMove(tree, { groupId: "c", targetId: "b", position: "inside" }));
		expect(nest).toEqual({ groupId: "c", fromParentId: null, toParentId: "b", siblingIds: ["c"] });
		const across = ok(planGroupMove(tree, { groupId: "b", targetId: "a2", position: "before" }));
		expect(across.toParentId).toBe("a");
		expect(across.siblingIds).toEqual(["a1", "b", "a2"]);
		const toTop = ok(planGroupMove(tree, { groupId: "a1", targetId: null, position: "inside" }));
		expect(toTop).toMatchObject({ fromParentId: "a", toParentId: null, siblingIds: ["a", "b", "c", "a1"] });
	});

	it("rejects cycles, self drops, missing groups and no-ops", () => {
		expect(planGroupMove(tree, { groupId: "a", targetId: "a11", position: "inside" })).toEqual({ ok: false, reason: "cycle" });
		expect(planGroupMove(tree, { groupId: "a", targetId: "a1", position: "before" })).toEqual({ ok: false, reason: "cycle" });
		expect(planGroupMove(tree, { groupId: "a", targetId: "a", position: "inside" })).toEqual({ ok: false, reason: "self" });
		expect(planGroupMove(tree, { groupId: "zz", targetId: "a", position: "inside" })).toEqual({ ok: false, reason: "missing" });
		expect(planGroupMove(tree, { groupId: "b", targetId: "c", position: "before" })).toEqual({ ok: false, reason: "noop" });
		expect(planGroupMove(tree, { groupId: "a1", targetId: "a", position: "inside" })).toMatchObject({ ok: true });
	});

	it("enforces the API's nesting limit", () => {
		const chain = [g("l0")];
		for (let i = 1; i <= MAX_NESTING_LEVEL; i++) chain.push(g(`l${i}`, `l${i - 1}`));
		chain.push(g("leaf"), g("deep"), g("deep1", "deep"));
		expect(planGroupMove(chain, { groupId: "leaf", targetId: `l${MAX_NESTING_LEVEL - 1}`, position: "inside" })).toMatchObject({ ok: true });
		expect(planGroupMove(chain, { groupId: "leaf", targetId: `l${MAX_NESTING_LEVEL}`, position: "inside" })).toEqual({ ok: false, reason: "depth" });
		expect(planGroupMove(chain, { groupId: "deep", targetId: `l${MAX_NESTING_LEVEL - 1}`, position: "inside" })).toEqual({ ok: false, reason: "depth" });
	});
});

describe("display orders and applying moves", () => {
	it("builds the bulk payload with gap-spaced absolute orders", () => {
		const plan = ok(planGroupMove(tree, { groupId: "c", targetId: "a", position: "before" }));
		expect(displayOrderPayload(plan)).toEqual({
			orders: [
				{ groupId: "c", displayOrder: 1000 },
				{ groupId: "a", displayOrder: 2000 },
				{ groupId: "b", displayOrder: 3000 },
			],
		});
	});

	it("re-sorts the list depth-first so trees built from it show the move", () => {
		const plan = ok(planGroupMove(tree, { groupId: "a", targetId: "c", position: "inside" }));
		const next = applyGroupMove(tree, plan);
		expect(next.map((x) => x.id)).toEqual(["b", "c", "a", "a1", "a11", "a2"]);
		expect(next.find((x) => x.id === "a")).toMatchObject({ parentId: "c", displayOrder: 1000 });
		expect(tree.find((x) => x.id === "a")?.parentId).toBeNull(); // input untouched
	});

	it("inverts a move back to the previous order and parent", () => {
		const plan = ok(planGroupMove(tree, { groupId: "a2", targetId: "b", position: "after" }));
		const after = applyGroupMove(tree, plan);
		const undo = invertGroupMove(tree, plan);
		expect(undo).toEqual({ groupId: "a2", fromParentId: null, toParentId: "a", siblingIds: ["a1", "a2"] });
		const restored = applyGroupMove(after, undo);
		expect(siblingIds(restored, "a")).toEqual(["a1", "a2"]);
		expect(siblingIds(restored, null)).toEqual(["a", "b", "c"]);
	});

	it("finds neighbour moves for Move up / Move down", () => {
		expect(neighbourMove(tree, "b", -1)).toEqual({ groupId: "b", targetId: "a", position: "before" });
		expect(neighbourMove(tree, "b", 1)).toEqual({ groupId: "b", targetId: "c", position: "after" });
		expect(neighbourMove(tree, "a", -1)).toBeNull();
		expect(neighbourMove(tree, "a2", 1)).toBeNull();
	});

	it("maps pointer offsets to drop positions", () => {
		expect(dropPositionFromPointer(2, 40, true)).toBe("before");
		expect(dropPositionFromPointer(20, 40, true)).toBe("inside");
		expect(dropPositionFromPointer(38, 40, true)).toBe("after");
		expect(dropPositionFromPointer(2, 40, false)).toBe("inside");
	});
});

describe("YouTube link drops", () => {
	it("parses videos, shorts, youtu.be and channel links", () => {
		expect(parseYouTubeLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1")).toEqual({
			kind: "video",
			videoId: "dQw4w9WgXcQ",
			url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
		});
		expect(parseYouTubeLink("/shorts/abcdefghijk")).toMatchObject({ kind: "video", videoId: "abcdefghijk" });
		expect(parseYouTubeLink("https://youtu.be/abcdefghijk?si=x")).toMatchObject({ kind: "video", videoId: "abcdefghijk" });
		expect(parseYouTubeLink("https://m.youtube.com/live/abcdefghijk")).toMatchObject({ kind: "video" });
		expect(parseYouTubeLink("https://www.youtube.com/@Veritasium/videos")).toEqual({
			kind: "channel",
			identity: { ucId: null, handle: "@veritasium" },
			url: "https://www.youtube.com/@veritasium",
		});
		expect(parseYouTubeLink("https://www.youtube.com/channel/UCHnyfMqiRRG1u-2MsSQLbXA")).toMatchObject({
			kind: "channel",
			identity: { ucId: "UCHnyfMqiRRG1u-2MsSQLbXA" },
		});
	});

	it("ignores other sites, playlists and malformed ids", () => {
		expect(parseYouTubeLink("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
		expect(parseYouTubeLink("https://www.youtube.com/playlist?list=PL1")).toBeNull();
		expect(parseYouTubeLink("https://www.youtube.com/watch?v=short")).toBeNull();
		expect(parseYouTubeLink("javascript:alert(1)")).toBeNull();
		expect(parseYouTubeLink("")).toBeNull();
	});

	it("reads the first URL of a uri-list", () => {
		expect(firstUrl("# comment\r\n\r\nhttps://a.test/x\nhttps://b.test")).toBe("https://a.test/x");
	});

	it("reads name, avatar and UC id from a channel page", () => {
		const html = `<link rel="canonical" href="https://www.youtube.com/channel/UCHnyfMqiRRG1u-2MsSQLbXA"><meta property="og:title" content="Tom &amp; Jerry"><meta property="og:image" content="https://yt3.ggpht.com/a=s900">`;
		expect(channelFromPageHtml(html)).toEqual({
			ucId: "UCHnyfMqiRRG1u-2MsSQLbXA",
			channelName: "Tom & Jerry",
			thumbnail: "https://yt3.ggpht.com/a=s900",
		});
	});

	it("decodes the card payload and rejects junk", () => {
		const info = decodeChannelDrag(JSON.stringify({ handle: "@Foo", channelName: "Foo", evil: 1 }));
		expect(info).toMatchObject({ handle: "@foo", channelId: "@foo", channelName: "Foo" });
		expect(info).not.toHaveProperty("evil");
		expect(decodeChannelDrag("{bad")).toBeNull();
		expect(decodeChannelDrag(JSON.stringify({ channelName: "No id" }))).toBeNull();
	});

	it("resolves a video through oEmbed and the channel page", async () => {
		const fetchImpl = mock(async (url: string) =>
			url.includes("/oembed")
				? { ok: true, json: async () => ({ author_name: "Veritasium", author_url: "https://www.youtube.com/@veritasium" }), text: async () => "" }
				: { ok: true, json: async () => ({}), text: async () => `"externalId":"UCHnyfMqiRRG1u-2MsSQLbXA" <meta property="og:image" content="https://yt3.ggpht.com/v">` },
		);
		const info = await resolveLinkChannel({ kind: "video", videoId: "abcdefghijk", url: "https://www.youtube.com/watch?v=abcdefghijk" }, fetchImpl as never);
		expect(info).toMatchObject({ ucId: "UCHnyfMqiRRG1u-2MsSQLbXA", channelId: "UCHnyfMqiRRG1u-2MsSQLbXA", channelName: "Veritasium", thumbnail: "https://yt3.ggpht.com/v" });
		expect(String(fetchImpl.mock.calls[0][0])).toContain("oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dabcdefghijk");
		expect(fetchImpl.mock.calls[1][0]).toBe("https://www.youtube.com/@veritasium");
	});

	it("keeps the handle when the channel page fails, and gives up when oEmbed does", async () => {
		const pageFails = async (url: string) =>
			url.includes("/oembed")
				? { ok: true, json: async () => ({ author_name: "Foo", author_url: "https://www.youtube.com/@foo" }), text: async () => "" }
				: { ok: false, json: async () => ({}), text: async () => "" };
		expect(await resolveLinkChannel({ kind: "video", videoId: "abcdefghijk", url: "u" }, pageFails as never)).toMatchObject({ channelId: "@foo", channelName: "Foo" });
		const down = async () => ({ ok: false, json: async () => ({}), text: async () => "" });
		expect(await resolveLinkChannel({ kind: "video", videoId: "abcdefghijk", url: "u" }, down as never)).toBeNull();
	});

	it("treats link drags (not our own rows) as droppable", () => {
		expect(isLinkDrag(["text/uri-list", "text/html"])).toBe(true);
		expect(isLinkDrag([CHANNEL_DRAG_MIME])).toBe(true);
		expect(isLinkDrag(["text/uri-list", GUIDE_DRAG_MIME])).toBe(false);
		expect(isLinkDrag(["Files"])).toBe(false);
		expect(isLinkDrag(null)).toBe(false);
	});

	it("identifies the channel of a dragged card or channel link", () => {
		document.body.innerHTML = `
			<ytd-video-renderer><a id="thumbnail" href="/watch?v=abcdefghijk"><img id="t"></a>
				<ytd-channel-name><a href="/@Fireship">Fireship</a></ytd-channel-name></ytd-video-renderer>
			<a id="link" href="/channel/UCsBjURrPoezykLs9EqgamOA"><span id="inner">Some Channel</span></a>
			<a id="plain" href="/watch?v=abcdefghijk">video</a>`;
		expect(channelForDragSource(document.getElementById("t")!)).toMatchObject({ handle: "@fireship", channelName: "Fireship" });
		expect(channelForDragSource(document.getElementById("inner")!)).toMatchObject({ ucId: "UCsBjURrPoezykLs9EqgamOA", channelName: "Some Channel" });
		expect(channelForDragSource(document.getElementById("plain")!)).toBeNull();
		document.body.innerHTML = "";
	});
});

describe("useGroupMoves", () => {
	const realFetch = globalThis.fetch;
	afterEach(() => {
		globalThis.fetch = realFetch;
	});
	const KEY = ["groups", { limit: 100 }];
	const list = [g("a", null, { icon: "lucide:a", category: "c", description: "d" }), g("b"), g("c")];

	function setup() {
		const client = createTestQueryClient();
		client.setQueryData(KEY, { data: list, pagination: {} });
		const notify = mock(() => {});
		const { result } = renderHook(() => useGroupMoves({ notify }), { wrapper: wrapperFor(client) });
		return { client, notify, result };
	}

	it("reorders optimistically, persists in one bulk call, and offers Undo", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ success: true }));
		const { client, notify, result } = setup();
		spyOn(client, "invalidateQueries").mockImplementation(async () => {});
		await act(() => result.current.moveGroup(list, { groupId: "c", targetId: "a", position: "before" }));
		const req = call(fetchMock, 0);
		expect(req.method).toBe("PUT");
		expect(req.url).toContain("/api/v2/groups/display-order/bulk");
		expect(req.body.orders.map((o: { groupId: string }) => o.groupId)).toEqual(["c", "a", "b"]);
		expect((client.getQueryData(KEY) as { data: Group[] }).data.map((x) => x.id)).toEqual(["c", "a", "b"]);
		const notice = (notify.mock.calls[0] as unknown as [{ variant: string; undo?: () => void }])[0];
		expect(notice.variant).toBe("success");
		expect(typeof notice.undo).toBe("function");
	});

	it("sends the group's own fields along with the new parent", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ success: true, data: { id: "a" } }));
		const { client, result } = setup();
		spyOn(client, "invalidateQueries").mockImplementation(async () => {});
		await act(() => result.current.moveGroup(list, { groupId: "a", targetId: "b", position: "inside" }));
		expect(call(fetchMock, 0).body).toEqual({ name: "A", icon: "lucide:a", description: "d", category: "c", parentId: "b" });
		expect(call(fetchMock, 1).body).toEqual({ orders: [{ groupId: "a", displayOrder: 1000 }] });
	});

	it("rolls back when the API fails, and reports rejected moves without calling it", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ message: "nope" }, 500));
		const { client, notify, result } = setup();
		spyOn(client, "invalidateQueries").mockImplementation(async () => {});
		await act(() => result.current.moveGroup(list, { groupId: "c", targetId: "a", position: "before" }));
		expect((client.getQueryData(KEY) as { data: Group[] }).data.map((x) => x.id)).toEqual(["a", "b", "c"]);
		expect((notify.mock.calls[0] as unknown as [{ variant: string }])[0].variant).toBe("error");
		const calls = fetchMock.mock.calls.length;
		await act(() => result.current.moveGroup([g("p"), g("k", "p")], { groupId: "p", targetId: "k", position: "inside" }));
		expect(fetchMock.mock.calls.length).toBe(calls);
	});

	it("moves a channel with PATCH and refuses duplicates in the target", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ data: {} }));
		const { client, notify, result } = setup();
		spyOn(client, "invalidateQueries").mockImplementation(async () => {});
		client.setQueryData(["group", "b"], { id: "b", channels: [{ id: "x9", channelId: "UCsBjURrPoezykLs9EqgamOA" }] });
		const channel = { id: "c1", name: "Fire", channelId: "UCsBjURrPoezykLs9EqgamOA" };
		await act(() => result.current.moveChannel({ channel, from: { id: "a", name: "A" }, to: { id: "b", name: "B" } }));
		expect(fetchMock).not.toHaveBeenCalled();
		expect((notify.mock.calls[0] as unknown as [{ variant: string }])[0].variant).toBe("info");
		await act(() => result.current.moveChannel({ channel, from: { id: "a", name: "A" }, to: { id: "c", name: "C" } }));
		const req = call(fetchMock, 0);
		expect(req.method).toBe("PATCH");
		expect(req.url).toContain("/api/v2/channels/c1");
		expect(req.body).toEqual({ id: "c1", groupId: "c" });
	});
});
