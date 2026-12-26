import { afterEach, describe, expect, it } from "bun:test";
import { ApiClient, apiClient } from "@/hooks/api/api-client";
import { API, call, jsonResponse, mockFetch } from "./helpers";
import { toastMock } from "./mocks";

const BASE = "https://api.example.com/api";
const realFetch = globalThis.fetch;

describe("ApiClient", () => {
	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	it("default instance uses PLASMO_PUBLIC_GROUPIFY_URL as base", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ id: "u1" }));
		await apiClient.get("/me");
		expect(call(fetchMock).url).toBe(`${API}/me`);
	});

	it("GET appends defined params and skips undefined ones", async () => {
		const fetchMock = mockFetch(() => jsonResponse({ ok: true }));
		await new ApiClient(BASE).get("/api/v2/channels", {
			page: 2,
			limit: 10,
			search: "news",
			groupId: undefined,
			active: false,
		});
		const { url, method, init } = call(fetchMock);
		expect(url).toBe(`${BASE}/api/v2/channels?page=2&limit=10&search=news&active=false`);
		expect(method).toBe("GET");
		expect(init.credentials).toBe("include");
	});

	it("GET URL-encodes param values", async () => {
		const fetchMock = mockFetch(() => jsonResponse({}));
		await new ApiClient(BASE).get("/search", { search: "a b&c" });
		expect(call(fetchMock).url).toBe(`${BASE}/search?search=a+b%26c`);
	});

	it("returns parsed JSON body", async () => {
		mockFetch(() => jsonResponse({ data: { id: 1 } }));
		await expect(new ApiClient(BASE).get("/x")).resolves.toEqual({ data: { id: 1 } });
	});

	it.each([
		["post", "POST"],
		["put", "PUT"],
		["patch", "PATCH"],
	] as const)("%s sends a JSON body", async (fn, method) => {
		const fetchMock = mockFetch(() => jsonResponse({}));
		await new ApiClient(BASE)[fn]("/groups/1", { name: "Music" });
		const c = call(fetchMock);
		expect(c.method).toBe(method);
		expect(c.url).toBe(`${BASE}/groups/1`);
		expect(c.body).toEqual({ name: "Music" });
		expect(c.headers["Content-Type"]).toBe("application/json");
	});

	it("post without data sends no body", async () => {
		const fetchMock = mockFetch(() => jsonResponse({}));
		await new ApiClient(BASE).post("/logout");
		expect(call(fetchMock).init.body).toBeUndefined();
	});

	it("delete uses DELETE method", async () => {
		const fetchMock = mockFetch(() => jsonResponse({}));
		await new ApiClient(BASE).delete("/groups/9");
		expect(call(fetchMock)).toMatchObject({ method: "DELETE", url: `${BASE}/groups/9` });
	});

	it("joins endpoints without a leading slash correctly", async () => {
		const fetchMock = mockFetch(() => jsonResponse({}));
		const client = new ApiClient(`${BASE}/`);
		await client.post("api/v2/groups", { name: "x" });
		await client.get("api/v3/groups");
		expect(call(fetchMock, 0).url).toBe(`${BASE}/api/v2/groups`);
		expect(call(fetchMock, 1).url).toBe(`${BASE}/api/v3/groups`);
	});

	it("postFormData lets the browser set the multipart Content-Type", async () => {
		const fetchMock = mockFetch(() => jsonResponse({}));
		const form = new FormData();
		form.append("file", "content");
		await new ApiClient(BASE).postFormData("/upload", form);
		const c = call(fetchMock);
		expect(c.body).toBe(form);
		expect(c.headers["Content-Type"]).toBeUndefined();
	});

	describe("headers", () => {
		it("setAuthToken / removeAuthToken manage the bearer header", async () => {
			const fetchMock = mockFetch(() => jsonResponse({}));
			const client = new ApiClient(BASE);
			client.setAuthToken("tok");
			await client.get("/a");
			client.removeAuthToken();
			await client.get("/b");
			expect(call(fetchMock, 0).headers.Authorization).toBe("Bearer tok");
			expect(call(fetchMock, 1).headers.Authorization).toBeUndefined();
		});

		it("setHeader / removeHeader manage custom headers", async () => {
			const fetchMock = mockFetch(() => jsonResponse({}));
			const client = new ApiClient(BASE);
			client.setHeader("X-Lang", "pt");
			await client.get("/a");
			client.removeHeader("X-Lang");
			await client.get("/b");
			expect(call(fetchMock, 0).headers["X-Lang"]).toBe("pt");
			expect(call(fetchMock, 1).headers["X-Lang"]).toBeUndefined();
		});

		it("headers are per-instance", async () => {
			const fetchMock = mockFetch(() => jsonResponse({}));
			const a = new ApiClient(BASE);
			a.setAuthToken("a");
			await new ApiClient(BASE).get("/x");
			expect(call(fetchMock).headers.Authorization).toBeUndefined();
		});
	});

	describe("errors", () => {
		it("rejects with message, status and field errors from the body", async () => {
			mockFetch(() =>
				jsonResponse({ message: "Invalid", errors: { name: ["required"] } }, 422),
			);
			await expect(new ApiClient(BASE).post("/groups", {})).rejects.toEqual({
				message: "Invalid",
				status: 422,
				errors: { name: ["required"] },
			});
			expect(toastMock.error).not.toHaveBeenCalled();
		});

		it("falls back to a generic message when the body is not JSON", async () => {
			mockFetch(() => new Response("<html>oops</html>", { status: 500 }));
			await expect(new ApiClient(BASE).get("/x")).rejects.toMatchObject({
				message: "An error occurred",
				status: 500,
			});
		});

		it("falls back to HTTP status when JSON body has no message", async () => {
			mockFetch(() => jsonResponse({}, 404));
			await expect(new ApiClient(BASE).get("/x")).rejects.toMatchObject({
				message: "HTTP 404",
				status: 404,
			});
		});

		it("on anonymous 401 rejects without a session-expired toast", async () => {
			mockFetch(() => jsonResponse({ message: "Unauthenticated" }, 401));
			await expect(new ApiClient(BASE).get("/me")).rejects.toMatchObject({
				status: 401,
			});
			expect(toastMock.error).not.toHaveBeenCalled();
		});

		it("on authenticated 401 shows a session-expired toast and rejects", async () => {
			mockFetch(() => jsonResponse({ message: "Unauthenticated" }, 401));
			const client = new ApiClient(BASE);
			client.setAuthToken("expired");
			await expect(client.get("/me")).rejects.toMatchObject({
				status: 401,
				message: "Unauthenticated",
			});
			expect(toastMock.error).toHaveBeenCalledTimes(1);
			expect(toastMock.error.mock.calls[0][0]).toMatch(/session expired/i);
		});

		it("maps network failures (TypeError) to status 0", async () => {
			globalThis.fetch = (() =>
				Promise.reject(new TypeError("Failed to fetch"))) as unknown as typeof fetch;
			await expect(new ApiClient(BASE).get("/x")).rejects.toEqual({
				message: "Network error. Please check your connection.",
				status: 0,
			});
		});

		it("re-throws non-network errors unchanged", async () => {
			const boom = new Error("boom");
			globalThis.fetch = (() => Promise.reject(boom)) as unknown as typeof fetch;
			await expect(new ApiClient(BASE).get("/x")).rejects.toBe(boom);
		});
	});
});

describe("ApiClient with a relative base", () => {
	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	it("GET works with the default '/api' base", async () => {
		const fetchMock = mockFetch(() => jsonResponse({}));
		await new ApiClient().get("/me", { a: 1 });
		expect(call(fetchMock).url).toBe("/api/me?a=1");
	});
});
