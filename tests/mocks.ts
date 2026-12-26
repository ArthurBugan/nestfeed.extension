import { mock } from "bun:test";

/** Shared stand-ins for modules mocked in setup.ts. */
export const toastMock = {
	error: mock((_message: string) => {}),
	success: mock((_message: string) => {}),
	info: mock((_message: string) => {}),
	warning: mock((_message: string) => {}),
};

/** In-memory replacement for @plasmohq/storage's Storage. */
export const plasmoStore = new Map<string, unknown>();

export class MockStorage {
	async get<T = unknown>(key: string): Promise<T | undefined> {
		return plasmoStore.get(key) as T | undefined;
	}
	async set(key: string, value: unknown) {
		plasmoStore.set(key, value);
	}
	async remove(key: string) {
		plasmoStore.delete(key);
	}
	async clear() {
		plasmoStore.clear();
	}
}
