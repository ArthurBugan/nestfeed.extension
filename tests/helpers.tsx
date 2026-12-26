import { mock } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

export const API = "https://api.test/api";

export function jsonResponse(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

/** Replaces global fetch; returns the mock so calls can be inspected. */
export function mockFetch(handler: Handler = () => jsonResponse({ data: null })) {
	const fn = mock((input: RequestInfo | URL, init: RequestInit = {}) =>
		Promise.resolve(handler(String(input), init)),
	);
	globalThis.fetch = fn as unknown as typeof fetch;
	return fn;
}

export function call(fn: ReturnType<typeof mockFetch>, index = 0) {
	const [url, init = {}] = fn.mock.calls[index] as [string, RequestInit?];
	return {
		url: String(url),
		method: init.method ?? "GET",
		headers: init.headers as Record<string, string>,
		body: typeof init.body === "string" ? JSON.parse(init.body) : init.body,
		init,
	};
}

export function createTestQueryClient() {
	return new QueryClient({
		defaultOptions: {
			queries: { retry: false, gcTime: Infinity },
			mutations: { retry: false },
		},
	});
}

export function wrapperFor(client: QueryClient) {
	return function Wrapper({ children }: { children: ReactNode }) {
		return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
	};
}
