import { describe, expect, it, mock } from "bun:test";
import {
	browserFromExtensionUrl,
	extensionApi,
	getBrowserType,
	setupToolbarAction,
} from "../src/lib/browser-compat";

const runtime = (base: string) => ({ getURL: (p: string) => `${base}${p}` });

describe("browserFromExtensionUrl", () => {
	it("maps each extension scheme", () => {
		expect(browserFromExtensionUrl("chrome-extension://abc/")).toBe("chrome");
		expect(browserFromExtensionUrl("moz-extension://abc/")).toBe("firefox");
		expect(browserFromExtensionUrl("safari-web-extension://abc/")).toBe("safari");
		expect(browserFromExtensionUrl("https://x/")).toBe("unknown");
		expect(browserFromExtensionUrl(undefined)).toBe("unknown");
	});
});

describe("extensionApi", () => {
	it("prefers the promise-based browser namespace", () => {
		const browser = { runtime: {} };
		const chrome = { runtime: {} };
		expect(extensionApi({ browser, chrome } as never)).toBe(browser);
		expect(extensionApi({ chrome } as never)).toBe(chrome);
		expect(extensionApi({} as never)).toBeUndefined();
	});
});

describe("getBrowserType", () => {
	it("tells Firefox apart even though it also defines chrome.runtime", () => {
		const rt = runtime("moz-extension://id/");
		expect(getBrowserType({ chrome: { runtime: rt }, browser: { runtime: rt } } as never)).toBe(
			"firefox",
		);
	});

	it("detects Safari and Chrome from the runtime URL", () => {
		const safari = runtime("safari-web-extension://id/");
		expect(getBrowserType({ chrome: { runtime: safari }, browser: { runtime: safari } } as never)).toBe(
			"safari",
		);
		expect(getBrowserType({ chrome: { runtime: runtime("chrome-extension://id/") } } as never)).toBe(
			"chrome",
		);
	});

	it("falls back to the globals when getURL is unavailable", () => {
		expect(getBrowserType({ chrome: { runtime: {} } } as never)).toBe("chrome");
		expect(getBrowserType({ browser: { runtime: {} } } as never)).toBe("firefox");
		expect(getBrowserType({ safari: {} } as never)).toBe("safari");
		expect(getBrowserType({} as never)).toBe("unknown");
	});

	it("uses the test environment's chrome-extension URL", () => {
		expect(getBrowserType()).toBe("chrome");
	});
});

describe("setupToolbarAction", () => {
	it("Chrome: opens the side panel on action click", () => {
		const setPanelBehavior = mock(() => Promise.resolve());
		setupToolbarAction({ chrome: { runtime: {}, sidePanel: { setPanelBehavior } } } as never);
		expect(setPanelBehavior).toHaveBeenCalledWith({ openPanelOnActionClick: true });
	});

	it("Firefox: sets the sidebar panel and toggles it synchronously on click", () => {
		let onClick: (() => void) | undefined;
		const toggle = mock(() => Promise.resolve());
		const setPanel = mock(() => Promise.resolve());
		setupToolbarAction({
			chrome: { runtime: {} },
			browser: {
				runtime: {},
				sidebarAction: { setPanel, toggle, open: mock() },
				browserAction: { onClicked: { addListener: (fn: () => void) => (onClick = fn) } },
			},
		} as never);
		expect(setPanel).toHaveBeenCalledWith({ panel: "sidepanel.html" });
		onClick?.();
		expect(toggle).toHaveBeenCalledTimes(1);
	});

	it("Firefox without toggle: falls back to open", () => {
		let onClick: (() => void) | undefined;
		const open = mock(() => Promise.resolve());
		setupToolbarAction({
			browser: {
				runtime: {},
				sidebarAction: { setPanel: () => Promise.resolve(), open },
				browserAction: { onClicked: { addListener: (fn: () => void) => (onClick = fn) } },
			},
		} as never);
		onClick?.();
		expect(open).toHaveBeenCalledTimes(1);
	});

	it("Safari (no side panel, no sidebar): does nothing and doesn't throw", () => {
		expect(() =>
			setupToolbarAction({ chrome: { runtime: {} }, browser: { runtime: {}, action: {} } } as never),
		).not.toThrow();
	});

	it("logs a rejected setPanelBehavior instead of throwing", async () => {
		const error = mock(() => {});
		const original = console.error;
		console.error = error;
		try {
			setupToolbarAction({
				chrome: { runtime: {}, sidePanel: { setPanelBehavior: () => Promise.reject(new Error("x")) } },
			} as never);
			await new Promise((r) => setTimeout(r, 0));
			expect(error).toHaveBeenCalled();
		} finally {
			console.error = original;
		}
	});
});
