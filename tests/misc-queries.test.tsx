import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useAllAnimes, useInfiniteAnimes } from "@/hooks/useQuery/useAnimes";
import { useDashboardTotal } from "@/hooks/useQuery/useDashboard";
import {
	useCheckDiscordSession,
	useCheckGoogleSession,
	useDisconnectDiscordSession,
	useDisconnectGoogleSession,
} from "@/hooks/useQuery/useSocialLogin";
import { useUser } from "@/hooks/useQuery/useUser";
import { API, call, createTestQueryClient, jsonResponse, mockFetch, wrapperFor } from "./helpers";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const wrapper = () => wrapperFor(createTestQueryClient());

describe("useUser", () => {
	it("returns the /me payload with renamed fields", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ id: "u1", email: "a@b.c", name: "A" }));
		const { result } = renderHook(() => useUser(), { wrapper: wrapper() });
		expect(result.current.loading).toBe(true);
		await waitFor(() => expect(result.current.loading).toBe(false));
		expect(result.current.userData).toEqual({ id: "u1", email: "a@b.c", name: "A" });
		expect(result.current.error).toBeNull();
		expect(call(fetchMock).url).toBe(`${API}/me`);
	});

	it("exposes the error without retrying when unauthenticated", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ message: "Unauthenticated" }, 401));
		const { result } = renderHook(() => useUser(), { wrapper: wrapper() });
		await waitFor(() => expect(result.current.loading).toBe(false));
		expect(result.current.userData).toBeUndefined();
		expect(result.current.error).toMatchObject({ status: 401 });
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});
});

describe("useDashboardTotal", () => {
	it("unwraps totals", async () => {
		const totals = { groups: 1, channels: 2, youtubeChannels: 2, sharedGroups: 0, animeChannels: 0 };
		const fetchMock = mockFetch(() => jsonResponse({ data: totals }));
		const { result } = renderHook(() => useDashboardTotal(), { wrapper: wrapper() });
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.data).toEqual(totals);
		expect(call(fetchMock).url).toBe(`${API}/api/v2/dashboard/total`);
	});
});

describe("animes", () => {
	it("useAllAnimes passes params through", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ data: [], pagination: {} }));
		const { result } = renderHook(() => useAllAnimes({ page: 2, search: "op" }), {
			wrapper: wrapper(),
		});
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(call(fetchMock).url).toBe(`${API}/api/v2/animes?page=2&search=op`);
	});

	it("useInfiniteAnimes stops when page reaches totalPages", async () => {
		const fetchMock = mockFetch(() =>
			jsonResponse({ data: [], pagination: { page: 1, totalPages: 1 } }),
		);
		const { result } = renderHook(() => useInfiniteAnimes({ limit: 5 }), {
			wrapper: wrapper(),
		});
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.hasNextPage).toBe(false);
		expect(call(fetchMock).url).toBe(`${API}/api/v2/animes?limit=5&page=1`);
	});
});

describe("social login", () => {
	it.each([
		["google", useCheckGoogleSession, "/auth/check-google-session"],
		["discord", useCheckDiscordSession, "/auth/check-discord-session"],
	] as const)("checks the %s session", async (provider, hook, path) => {
		const status = { connected: true, provider, expired: false, expiresAt: null };
		const fetchMock = mockFetch(() => jsonResponse({ data: status }));
		const { result } = renderHook(() => hook(), { wrapper: wrapper() });
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.data).toEqual(status);
		expect(call(fetchMock).url).toBe(`${API}${path}`);
	});

	it("does not retry a failed session check", async () => {
		const fetchMock = mockFetch(() => jsonResponse({}, 500));
		const client = createTestQueryClient();
		client.setDefaultOptions({ queries: { retry: 3 } });
		const { result } = renderHook(() => useCheckGoogleSession(), {
			wrapper: wrapperFor(client),
		});
		await waitFor(() => expect(result.current.isError).toBe(true));
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it.each([
		["google", useDisconnectGoogleSession, "/auth/disconnect-google"],
		["discord", useDisconnectDiscordSession, "/auth/disconnect-discord"],
	] as const)("disconnects %s with DELETE", async (_p, hook, path) => {
		const fetchMock = mockFetch(() => jsonResponse({ data: "ok" }));
		const { result } = renderHook(() => hook(), { wrapper: wrapper() });
		let out: string | undefined;
		await act(async () => {
			out = await result.current.mutateAsync();
		});
		expect(out).toBe("ok");
		expect(call(fetchMock)).toMatchObject({ method: "DELETE", url: `${API}${path}` });
	});
});
