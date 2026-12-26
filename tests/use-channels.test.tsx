import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";
import {
	useAllChannels,
	useChannel,
	useChannels,
	useChannelsByGroup,
	useCreateChannel,
	useDeleteChannelMutation,
	useUpdateChannel,
	useUpdateChannelsBatch,
} from "@/hooks/useQuery/useChannels";
import { API, call, createTestQueryClient, jsonResponse, mockFetch, wrapperFor } from "./helpers";

const realFetch = globalThis.fetch;
let logSpy: ReturnType<typeof spyOn>;
beforeEach(() => {
	logSpy = spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
	globalThis.fetch = realFetch;
	logSpy.mockRestore();
});

function setup() {
	const client = createTestQueryClient();
	const invalidate = spyOn(client, "invalidateQueries");
	return { client, invalidate, wrapper: wrapperFor(client) };
}
const keys = (spy: ReturnType<typeof setup>["invalidate"]) =>
	spy.mock.calls.map(([f]) => f?.queryKey);

const page = (n: number, totalPages: number) => ({
	data: [{ id: `c${n}` }],
	pagination: { page: n, totalPages, total: totalPages, limit: 1 },
});

describe("channel queries", () => {
	it("useChannels paginates until the last page", async () => {
		const fetchMock = mockFetch((url) => {
			const p = Number(new URL(url).searchParams.get("page"));
			return jsonResponse(page(p, 2));
		});
		const { wrapper } = setup();
		const { result } = renderHook(() => useChannels({ limit: 1, groupId: "g1" }), {
			wrapper,
		});
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.hasNextPage).toBe(true);
		expect(call(fetchMock).url).toBe(`${API}/api/v2/channels?limit=1&groupId=g1&page=1`);

		await act(() => result.current.fetchNextPage());
		await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
		expect(result.current.hasNextPage).toBe(false);
		expect(call(fetchMock, 1).url).toContain("page=2");
	});

	it("useAllChannels fetches a single page", async () => {
		const fetchMock = mockFetch(() => jsonResponse(page(1, 1)));
		const { wrapper } = setup();
		const { result } = renderHook(() => useAllChannels({ search: "lofi" }), { wrapper });
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.data?.data).toEqual([{ id: "c1" }] as never);
		expect(call(fetchMock).url).toBe(`${API}/api/v2/channels?search=lofi`);
	});

	it("useChannel unwraps data and is disabled without id", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ data: { id: "c1" } }));
		const { wrapper } = setup();
		const idle = renderHook(() => useChannel(""), { wrapper });
		expect(idle.result.current.fetchStatus).toBe("idle");
		const { result } = renderHook(() => useChannel("c1"), { wrapper });
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.data).toEqual({ id: "c1" } as never);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(call(fetchMock).url).toBe(`${API}/api/v2/channels/c1`);
	});

	it("useChannelsByGroup hits the group endpoint", async () => {
		const fetchMock = mockFetch(() => jsonResponse(page(1, 1)));
		const { wrapper } = setup();
		const { result } = renderHook(() => useChannelsByGroup("g1", { page: 1 }), { wrapper });
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(call(fetchMock).url).toBe(`${API}/api/v2/channels/group/g1?page=1`);
	});
});

describe("channel mutations", () => {
	it("useCreateChannel posts to the group's v3 endpoint", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ data: { id: "c9" } }));
		const { wrapper, invalidate } = setup();
		const { result } = renderHook(() => useCreateChannel(), { wrapper });
		const payload = { name: "Chan", channelId: "UC1", url: "UC1", groupId: "g1" };
		await expect(result.current.mutateAsync(payload)).resolves.toEqual({ id: "c9" } as never);
		expect(call(fetchMock)).toMatchObject({
			method: "POST",
			url: `${API}/api/v3/groups/g1/channels`,
			body: payload,
		});
		expect(keys(invalidate)).toEqual([["channels"], ["groups"], ["group"]]);
	});

	it("useUpdateChannel patches and invalidates lists and details", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ data: { id: "c1" } }));
		const { wrapper, invalidate } = setup();
		const { result } = renderHook(() => useUpdateChannel(), { wrapper });
		await result.current.mutateAsync({ id: "c1", data: { id: "c1", groupId: "g2" } });
		expect(call(fetchMock)).toMatchObject({
			method: "PATCH",
			url: `${API}/api/v2/channels/c1`,
			body: { id: "c1", groupId: "g2" },
		});
		expect(keys(invalidate)).toEqual([
			["channels"],
			["animes"],
			["channel", "c1"],
			["anime", "c1"],
		]);
	});

	it("useDeleteChannelMutation deletes and invalidates channels and groups", async () => {
		const fetchMock = mockFetch(() => jsonResponse({}));
		const { wrapper, invalidate } = setup();
		const { result } = renderHook(() => useDeleteChannelMutation(), { wrapper });
		await result.current.mutateAsync({ channelId: "c1" });
		expect(call(fetchMock)).toMatchObject({ method: "DELETE", url: `${API}/api/v2/channels/c1` });
		expect(keys(invalidate)).toEqual([["channels"], ["groups"], ["group"]]);
	});

	it("useUpdateChannelsBatch patches the first channel's group and invalidates it", async () => {
		const fetchMock = mockFetch(() =>
			jsonResponse({ data: [{ id: "c1", groupId: "g1" }] }),
		);
		const { wrapper, invalidate } = setup();
		const { result } = renderHook(() => useUpdateChannelsBatch(), { wrapper });
		const channels = [
			{ id: "c1", groupId: "g1" },
			{ id: "c2", groupId: "g1" },
		];
		await result.current.mutateAsync({ channels });
		expect(call(fetchMock)).toMatchObject({
			method: "PATCH",
			url: `${API}/api/v3/channels/g1/batch`,
			body: { channels },
		});
		expect(keys(invalidate)).toEqual([["channels"], ["group", "g1"]]);
	});

	it("useUpdateChannelsBatch skips the group invalidation for an empty result", async () => {
		mockFetch(() => jsonResponse({ data: [] }));
		const { wrapper, invalidate } = setup();
		const { result } = renderHook(() => useUpdateChannelsBatch(), { wrapper });
		await result.current.mutateAsync({ channels: [{ id: "c1", groupId: "g1" }] });
		expect(keys(invalidate)).toEqual([["channels"]]);
	});
});
