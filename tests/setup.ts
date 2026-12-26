// Preloaded by `bun test` (see bunfig.toml): gives tests a browser-like DOM,
// a minimal `chrome` extension API and unmounts React trees between tests.
import { GlobalRegistrator } from "@happy-dom/global-registrator";

// Bun auto-loads .env; pin the API origin so tests never depend on it.
process.env.PLASMO_PUBLIC_GROUPIFY_URL = "https://api.test/api";

GlobalRegistrator.register({ url: "http://localhost:3000/" });

type Area = Record<string, unknown>;

function storageArea() {
	let data: Area = {};
	const pick = (keys?: string | string[] | Area | null): Area => {
		if (keys == null) return { ...data };
		if (typeof keys === "string") return keys in data ? { [keys]: data[keys] } : {};
		if (Array.isArray(keys))
			return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]]));
		return Object.fromEntries(
			Object.entries(keys).map(([k, fallback]) => [k, k in data ? data[k] : fallback]),
		);
	};
	return {
		get: async (keys?: string | string[] | Area | null) => pick(keys),
		set: async (items: Area) => {
			data = { ...data, ...items };
		},
		remove: async (keys: string | string[]) => {
			for (const k of Array.isArray(keys) ? keys : [keys]) delete data[k];
		},
		clear: async () => {
			data = {};
		},
	};
}

const listeners = () => ({
	addListener: () => {},
	removeListener: () => {},
	hasListener: () => false,
});

(globalThis as unknown as { chrome: unknown }).chrome = {
	storage: {
		local: storageArea(),
		sync: storageArea(),
		session: storageArea(),
		onChanged: listeners(),
	},
	runtime: {
		id: "test-extension",
		sendMessage: async () => undefined,
		onMessage: listeners(),
		getURL: (path: string) => `chrome-extension://test-extension/${path}`,
	},
	tabs: {
		query: async () => [],
		create: async () => ({}),
	},
};

const { afterEach, mock } = await import("bun:test");
const { cleanup } = await import("@testing-library/react");
const { toastMock, MockStorage, plasmoStore } = await import("./mocks");

mock.module("sonner", () => ({ toast: toastMock, Toaster: () => null }));
mock.module("@plasmohq/storage", () => ({ Storage: MockStorage }));

afterEach(() => {
	cleanup();
	localStorage.clear();
	plasmoStore.clear();
	for (const fn of Object.values(toastMock)) fn.mockClear();
});
