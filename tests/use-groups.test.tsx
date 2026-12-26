import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { renderHook, waitFor } from "@testing-library/react";
import {
	useCreateGroup,
	useDeleteGroup,
	useGroup,
	useGroups,
	useUpdateGroup,
	useUpdateGroupDisplayOrder,
} from "@/hooks/useQuery/useGroups";
import { API, call, createTestQueryClient, jsonResponse, mockFetch, wrapperFor } from "./helpers";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

function setup() {
	const client = createTestQueryClient();
	const invalidate = spyOn(client, "invalidateQueries");
	return { client, invalidate, wrapper: wrapperFor(client) };
}

const invalidatedKeys = (spy: ReturnType<typeof setup>["invalidate"]) =>
	spy.mock.calls.map(([f]) => f?.queryKey);

describe("group queries", () => {
	it("useGroups fetches v3 groups with params and include=channels", async () => {
		const page = { data: [{ id: "g1" }], pagination: { page: 1, totalPages: 1 } };
		const fetchMock = mockFetch(() => jsonResponse(page));
		const { wrapper } = setup();
		const { result } = renderHook(
			() => useGroups({ page: 1, limit: 50, includeChannels: true }),
			{ wrapper },
		);
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.data).toEqual(page as never);
		const { url } = call(fetchMock);
		const parsed = new URL(url);
		expect(parsed.origin + parsed.pathname).toBe(`${API}/api/v3/groups`);
		expect(Object.fromEntries(parsed.searchParams)).toEqual({
			page: "1",
			limit: "50",
			includeChannels: "true",
			include: "channels",
		});
	});

	it("useGroups omits include when channels are not requested", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ data: [], pagination: {} }));
		const { wrapper } = setup();
		const { result } = renderHook(() => useGroups(), { wrapper });
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(call(fetchMock).url).toBe(`${API}/api/v3/groups`);
	});

	it("useGroup unwraps the data envelope", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ data: { id: "g1", name: "Music" } }));
		const { wrapper } = setup();
		const { result } = renderHook(() => useGroup("g1"), { wrapper });
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.data).toMatchObject({ id: "g1", name: "Music" });
		expect(call(fetchMock).url).toBe(`${API}/api/v2/groups/g1`);
	});

	it("useGroup stays idle without an id", () => {
		const fetchMock = mockFetch();
		const { wrapper } = setup();
		const { result } = renderHook(() => useGroup(""), { wrapper });
		expect(result.current.fetchStatus).toBe("idle");
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("surfaces API errors", async () => {
		mockFetch(() => jsonResponse({ message: "Not found" }, 404));
		const { wrapper } = setup();
		const { result } = renderHook(() => useGroup("nope"), { wrapper });
		await waitFor(() => expect(result.current.isError).toBe(true));
		expect(result.current.error).toMatchObject({ status: 404, message: "Not found" });
	});
});

describe("group mutations", () => {
	it("useCreateGroup posts and invalidates groups", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ data: { id: "new" } }));
		const { wrapper, invalidate } = setup();
		const { result } = renderHook(() => useCreateGroup(), { wrapper });
		const created = await result.current.mutateAsync({ name: "News", icon: "x" });
		expect(created).toMatchObject({ id: "new" });
		expect(call(fetchMock)).toMatchObject({
			method: "POST",
			url: `${API}/api/v2/groups`,
			body: { name: "News", icon: "x" },
		});
		expect(invalidatedKeys(invalidate)).toEqual([["groups"]]);
	});

	it("useUpdateGroup puts and invalidates list + detail", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ data: { id: "g1", name: "New" } }));
		const { wrapper, invalidate } = setup();
		const { result } = renderHook(() => useUpdateGroup(), { wrapper });
		await result.current.mutateAsync({ id: "g1", data: { name: "New" } });
		expect(call(fetchMock)).toMatchObject({
			method: "PUT",
			url: `${API}/api/v2/groups/g1`,
			body: { name: "New" },
		});
		expect(invalidatedKeys(invalidate)).toEqual([["groups"], ["group", "g1"]]);
	});

	it("useDeleteGroup deletes and invalidates groups", async () => {
		const fetchMock = mockFetch(() => jsonResponse({}));
		const { wrapper, invalidate } = setup();
		const { result } = renderHook(() => useDeleteGroup(), { wrapper });
		await result.current.mutateAsync("g1");
		expect(call(fetchMock)).toMatchObject({ method: "DELETE", url: `${API}/api/v2/groups/g1` });
		expect(invalidatedKeys(invalidate)).toEqual([["groups"]]);
	});

	it("useUpdateGroupDisplayOrder sends display_order", async () => {
		const fetchMock = mockFetch(() => jsonResponse({}));
		const { wrapper, invalidate } = setup();
		const { result } = renderHook(() => useUpdateGroupDisplayOrder(), { wrapper });
		await result.current.mutateAsync({ groupId: "g1", displayOrder: 3 });
		expect(call(fetchMock)).toMatchObject({
			method: "PUT",
			url: `${API}/api/v2/groups/g1/display-order`,
			body: { display_order: 3 },
		});
		expect(invalidatedKeys(invalidate)).toEqual([["groups"]]);
	});

	it("invalidating groups refetches cached group lists", async () => {
		let n = 0;
		mockFetch((url, init) =>
			init.method === "POST"
				? jsonResponse({ data: { id: "x" } })
				: jsonResponse({ data: [], pagination: { n: ++n } }),
		);
		const { wrapper } = setup();
		const list = renderHook(() => useGroups({ page: 1 }), { wrapper });
		await waitFor(() => expect(list.result.current.isSuccess).toBe(true));
		const create = renderHook(() => useCreateGroup(), { wrapper });
		await create.result.current.mutateAsync({ name: "x" });
		await waitFor(() =>
			expect(list.result.current.data?.pagination).toEqual({ n: 2 } as never),
		);
	});

	it("mutation errors reject with the API error", async () => {
		mockFetch(() => jsonResponse({ message: "Name taken" }, 422));
		const { wrapper, invalidate } = setup();
		const { result } = renderHook(() => useCreateGroup(), { wrapper });
		await expect(result.current.mutateAsync({ name: "dup" })).rejects.toMatchObject({
			status: 422,
		});
		expect(invalidate).not.toHaveBeenCalled();
	});
});
