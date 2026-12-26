import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";
import { apiClient } from "@/hooks/api/api-client";
import {
	useConfirmSubscriptionMutation,
	useForgotPasswordMutation,
	useLoginMutation,
	useRegisterMutation,
} from "@/hooks/mutations/useAuthMutations";
import {
	useDeleteAccountMutation,
	useLogoutMutation,
	useUpdateProfileMutation,
} from "@/hooks/mutations/useUserMutations";
import { API, call, createTestQueryClient, jsonResponse, mockFetch, wrapperFor } from "./helpers";
import { plasmoStore } from "./mocks";

const realFetch = globalThis.fetch;
const spies: { mockRestore(): void }[] = [];
beforeEach(() => {
	spies.push(spyOn(console, "log").mockImplementation(() => {}));
	spies.push(spyOn(console, "error").mockImplementation(() => {}));
});
afterEach(() => {
	globalThis.fetch = realFetch;
	apiClient.removeAuthToken();
	for (const s of spies.splice(0)) s.mockRestore();
});

function setup() {
	const client = createTestQueryClient();
	const invalidate = spyOn(client, "invalidateQueries");
	return { client, invalidate, wrapper: wrapperFor(client) };
}

/** Fetch mock that answers the first call with `body` and records later headers. */
function respondWith(body: unknown, status = 200) {
	return mockFetch(() => jsonResponse(body, status));
}

describe("useLoginMutation", () => {
	it("posts credentials, persists the token and authenticates later requests", async () => {
		const fetchMock = respondWith({ user: { id: "u1" }, data: "jwt-123" });
		const { wrapper, invalidate } = setup();
		const { result } = renderHook(() => useLoginMutation(), { wrapper });

		const token = await result.current.mutateAsync({ email: "a@b.c", password: "pw" });

		expect(token).toBe("jwt-123");
		expect(call(fetchMock)).toMatchObject({
			method: "POST",
			url: `${API}/authorize`,
			body: { email: "a@b.c", password: "pw" },
		});
		expect(localStorage.getItem("authToken")).toBe("jwt-123");
		expect(invalidate.mock.calls.map(([f]) => f?.queryKey)).toEqual([["user"]]);

		await apiClient.get("/me");
		expect(call(fetchMock, 1).headers.Authorization).toBe("Bearer jwt-123");
	});

	it("does not store anything when the response has no token", async () => {
		const fetchMock = respondWith({ user: { id: "u1" } });
		const { wrapper } = setup();
		const { result } = renderHook(() => useLoginMutation(), { wrapper });
		await result.current.mutateAsync({ email: "a@b.c", password: "pw" });
		expect(localStorage.getItem("authToken")).toBeNull();
		await apiClient.get("/me");
		expect(call(fetchMock, 1).headers.Authorization).toBeUndefined();
	});

	it("rejects with the API error and leaves the user cache alone", async () => {
		respondWith({ message: "Invalid credentials" }, 422);
		const { wrapper, invalidate } = setup();
		const { result } = renderHook(() => useLoginMutation(), { wrapper });
		await expect(
			result.current.mutateAsync({ email: "a@b.c", password: "bad" }),
		).rejects.toMatchObject({ status: 422, message: "Invalid credentials" });
		expect(invalidate).not.toHaveBeenCalled();
		expect(localStorage.getItem("authToken")).toBeNull();
	});

	it("exposes the error state when using mutate()", async () => {
		respondWith({ message: "nope" }, 422);
		const { wrapper } = setup();
		const { result } = renderHook(() => useLoginMutation(), { wrapper });
		act(() => result.current.mutate({ email: "a", password: "b" }));
		await waitFor(() => expect(result.current.isError).toBe(true));
		expect(result.current.error).toMatchObject({ status: 422 });
	});
});

describe("useRegisterMutation", () => {
	const credentials = { name: "A", email: "a@b.c", password: "pw", encryptedPassword: "enc" };

	it("stores the token in localStorage and extension storage", async () => {
		const fetchMock = respondWith({
			data: { user: { id: "u1" }, data: "jwt-reg", message: "ok" },
		});
		const { wrapper } = setup();
		const { result } = renderHook(() => useRegisterMutation(), { wrapper });
		const res = await result.current.mutateAsync(credentials);
		expect(res).toMatchObject({ data: "jwt-reg", message: "ok" });
		expect(call(fetchMock)).toMatchObject({
			method: "POST",
			url: `${API}/registration`,
			body: credentials,
		});
		expect(localStorage.getItem("authToken")).toBe("jwt-reg");
		expect(plasmoStore.get("authorization")).toBe("jwt-reg");
		await apiClient.get("/me");
		expect(call(fetchMock, 1).headers.Authorization).toBe("Bearer jwt-reg");
	});

	it("skips persistence without a token", async () => {
		respondWith({ data: { user: { id: "u1" }, message: "verify email" } });
		const { wrapper } = setup();
		const { result } = renderHook(() => useRegisterMutation(), { wrapper });
		await result.current.mutateAsync(credentials);
		expect(localStorage.getItem("authToken")).toBeNull();
		expect(plasmoStore.has("authorization")).toBe(false);
	});
});

describe("other auth mutations", () => {
	it("useForgotPasswordMutation posts to /forget-password", async () => {
		const fetchMock = respondWith({ data: { success: true, message: "sent" } });
		const { wrapper } = setup();
		const { result } = renderHook(() => useForgotPasswordMutation(), { wrapper });
		const body = { email: "a@b.c", encrypted_password: "enc" };
		await expect(result.current.mutateAsync(body)).resolves.toEqual({
			success: true,
			message: "sent",
		});
		expect(call(fetchMock)).toMatchObject({ method: "POST", url: `${API}/forget-password`, body });
	});

	it("useConfirmSubscriptionMutation posts the token in the path", async () => {
		const fetchMock = respondWith({ data: { success: true, message: "ok" } });
		const { wrapper } = setup();
		const { result } = renderHook(() => useConfirmSubscriptionMutation(), { wrapper });
		await result.current.mutateAsync({ token: "abc" });
		expect(call(fetchMock)).toMatchObject({
			method: "POST",
			url: `${API}/subscription/confirm/abc`,
		});
	});
});

describe("user mutations", () => {
	it("useUpdateProfileMutation puts the profile", async () => {
		const fetchMock = respondWith({ data: { user: { id: "u1", name: "B" }, message: "ok" } });
		const { wrapper } = setup();
		const { result } = renderHook(() => useUpdateProfileMutation(), { wrapper });
		const res = await result.current.mutateAsync({ name: "B" });
		expect(res.user.name).toBe("B");
		expect(call(fetchMock)).toMatchObject({
			method: "PUT",
			url: `${API}/user/profile`,
			body: { name: "B" },
		});
	});

	it("useDeleteAccountMutation deletes the account", async () => {
		const fetchMock = respondWith({ data: { message: "bye" } });
		const { wrapper } = setup();
		const { result } = renderHook(() => useDeleteAccountMutation(), { wrapper });
		await expect(result.current.mutateAsync()).resolves.toEqual({ message: "bye" });
		expect(call(fetchMock)).toMatchObject({ method: "DELETE", url: `${API}/user/account` });
	});

	it("useLogoutMutation posts /logout and calls the callback on success", async () => {
		const fetchMock = respondWith({ data: { message: "ok" } });
		const onLoggedOut = mock(() => {});
		const { wrapper } = setup();
		const { result } = renderHook(() => useLogoutMutation(onLoggedOut), { wrapper });
		await result.current.mutateAsync();
		expect(call(fetchMock)).toMatchObject({ method: "POST", url: `${API}/logout` });
		expect(call(fetchMock).init.body).toBeUndefined();
		expect(onLoggedOut).toHaveBeenCalledTimes(1);
	});

	it("useLogoutMutation does not call the callback on failure", async () => {
		respondWith({ message: "err" }, 500);
		const onLoggedOut = mock(() => {});
		const { wrapper } = setup();
		const { result } = renderHook(() => useLogoutMutation(onLoggedOut), { wrapper });
		await expect(result.current.mutateAsync()).rejects.toMatchObject({ status: 500 });
		expect(onLoggedOut).not.toHaveBeenCalled();
	});
});
