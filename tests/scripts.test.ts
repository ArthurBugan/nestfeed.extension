import { existsSync } from "node:fs";
import { describe, expect, it } from "bun:test";
import {
	BRAND_ICONS,
	GECKO_ID,
	patchManifest,
	SAFARI_POPUP_STYLE,
	toSafariPopupHtml,
} from "../scripts/patch-manifest";
import { updateXcodeProject } from "../scripts/update-xcode";

const base = () => ({
	name: "dev name",
	version: "0.0.1",
	action: { default_popup: "popup.html", default_title: "T" },
	side_panel: { default_path: "sidepanel.html" },
	permissions: ["storage"],
});

describe("patchManifest", () => {
	it("chrome: sets localized name/description, version and removes the action popup", () => {
		const m = patchManifest("chrome", base(), "2.0.0");
		expect(m.name).toBe("__MSG_extensionName__");
		expect(m.version).toBe("2.0.0");
		expect(m.description).toBe("__MSG_extensionDescription__");
		expect(m.default_locale).toBe("en");
		expect(m.action).toEqual({ default_title: "T" });
		expect(m.side_panel).toEqual({ default_path: "sidepanel.html" });
	});

	it("chrome: tolerates a manifest without action", () => {
		const { action: _a, ...rest } = base();
		expect(patchManifest("chrome", rest, "1.0.0").action).toBeUndefined();
	});

	it("firefox: adds sidebar_action and a titled browser_action without popup", () => {
		const m = patchManifest(
			"firefox",
			{ ...base(), browser_action: { default_popup: "popup.html", default_icon: "i.png" } },
			"2.0.0",
		);
		expect(m.sidebar_action).toEqual({
			default_panel: "sidepanel.html",
			default_title: "__MSG_extensionName__",
			default_icon: BRAND_ICONS,
		});
		expect(m.browser_action).toEqual({
			default_icon: BRAND_ICONS,
			default_title: "__MSG_extensionName__",
		});
	});

	it("firefox: creates browser_action when missing", () => {
		const m = patchManifest("firefox", base(), "2.0.0");
		expect(m.browser_action).toEqual({ default_title: "__MSG_extensionName__", default_icon: BRAND_ICONS });
	});

	it("safari: uses the short name, drops side_panel and forces the popup", () => {
		const m = patchManifest("safari", { ...base(), action: { default_title: "T" } }, "3.1.0");
		expect(m.name).toBe("__MSG_extensionShortName__");
		expect(m.side_panel).toBeUndefined();
		expect(m.action).toEqual({ default_title: "T", default_popup: "popup.html" });
		expect(m.version).toBe("3.1.0");
	});

	it("firefox: adds the gecko id, min versions and data collection declaration", () => {
		const m = patchManifest("firefox", base(), "2.0.0");
		expect(GECKO_ID).toBe("{f9477bdb-fc93-412a-a864-5e8667e1d8cd}");
		expect(m.browser_specific_settings.gecko).toEqual({
			id: GECKO_ID,
			strict_min_version: "140.0",
			data_collection_permissions: {
				required: ["authenticationInfo", "personallyIdentifyingInfo", "websiteContent"],
			},
		});
		expect(m.browser_specific_settings.gecko_android).toEqual({ strict_min_version: "142.0" });
	});

	it("firefox: keeps unrelated gecko settings", () => {
		const m = patchManifest(
			"firefox",
			{ ...base(), browser_specific_settings: { gecko: { update_url: "u" } } },
			"2.0.0",
		);
		expect(m.browser_specific_settings.gecko.update_url).toBe("u");
		expect(m.browser_specific_settings.gecko.id).toBe(GECKO_ID);
	});

	it("firefox: ships the Nestfeed brand icons everywhere", () => {
		const m = patchManifest("firefox", base(), "2.0.0");
		expect(m.icons).toEqual(BRAND_ICONS);
		expect(m.browser_action.default_icon).toEqual(BRAND_ICONS);
		expect(m.sidebar_action.default_icon).toEqual(BRAND_ICONS);
		for (const path of Object.values(BRAND_ICONS)) {
			const size = path.match(/(\d+)\.png$/)![1];
			expect(existsSync(`assets/brand/nestfeed/icon${size}.png`)).toBe(true);
		}
	});

	it("firefox: drops keys and permissions Firefox doesn't implement", () => {
		const m = patchManifest(
			"firefox",
			{
				...base(),
				permissions: ["storage", "scripting", "sidePanel", "https://x/*"],
				externally_connectable: { matches: ["*://*.x.com/*"] },
			},
			"2.0.0",
		);
		expect(m.permissions).toEqual(["storage", "scripting", "https://x/*"]);
		expect(m.externally_connectable).toBeUndefined();
		expect(m.side_panel).toBeUndefined();
	});

	it("safari: drops the sidePanel permission but keeps externally_connectable", () => {
		const m = patchManifest(
			"safari",
			{
				...base(),
				permissions: ["storage", "scripting", "sidePanel"],
				externally_connectable: { matches: ["*://*.x.com/*"] },
			},
			"2.0.0",
		);
		expect(m.permissions).toEqual(["storage", "scripting"]);
		expect(m.externally_connectable).toEqual({ matches: ["*://*.x.com/*"] });
		expect(m.browser_specific_settings).toBeUndefined();
	});

	it("chrome: keeps sidePanel and has no gecko settings", () => {
		const m = patchManifest("chrome", { ...base(), permissions: ["sidePanel"] }, "2.0.0");
		expect(m.permissions).toEqual(["sidePanel"]);
		expect(m.browser_specific_settings).toBeUndefined();
	});

	it("removes duplicate web_accessible_resources entries", () => {
		const entry = { matches: ["https://youtube.com/*"], resources: ["a.css"] };
		const other = { matches: ["https://x/*"], resources: ["a.css"] };
		const m = patchManifest(
			"safari",
			{ ...base(), web_accessible_resources: [entry, { ...entry }, other, structuredClone(entry)] },
			"1.0.0",
		);
		expect(m.web_accessible_resources).toEqual([entry, other]);
		// MV2 string lists too.
		const ff = patchManifest("firefox", { ...base(), web_accessible_resources: ["a", "b", "a"] }, "1.0.0");
		expect(ff.web_accessible_resources).toEqual(["a", "b"]);
	});

	it("does not mutate the input manifest", () => {
		const input = base();
		const snapshot = structuredClone(input);
		patchManifest("chrome", input, "9.9.9");
		patchManifest("safari", input, "9.9.9");
		expect(input).toEqual(snapshot);
	});
});

describe("toSafariPopupHtml", () => {
	const html = '<!DOCTYPE html><html><head><title>T</title></head><body><div id="__plasmo"></div></body></html>';

	it("pins the popup size inside <head>", () => {
		const out = toSafariPopupHtml(html);
		expect(out).toContain(`${SAFARI_POPUP_STYLE}</head>`);
		expect(SAFARI_POPUP_STYLE).toContain("width:380px");
		expect(SAFARI_POPUP_STYLE).toContain("pointer:coarse");
	});

	it("is idempotent", () => {
		const once = toSafariPopupHtml(html);
		expect(toSafariPopupHtml(once)).toBe(once);
	});

	it("handles markup without a head", () => {
		expect(toSafariPopupHtml("<div></div>")).toBe(`${SAFARI_POPUP_STYLE}<div></div>`);
	});
});

describe("updateXcodeProject", () => {
	const pbx = `
		MARKETING_VERSION = 1.0;
		CURRENT_PROJECT_VERSION = 1;
		PRODUCT_NAME = "$(TARGET_NAME)";
		OTHER = 1.0;
		MARKETING_VERSION = 1.2.3;
		PRODUCT_NAME = Old;
	`;

	it("replaces every version and product name occurrence", () => {
		const out = updateXcodeProject(pbx, "2.5.0", "My App");
		expect(out.match(/MARKETING_VERSION = 2\.5\.0;/g)).toHaveLength(2);
		expect(out).toContain("CURRENT_PROJECT_VERSION = 2.5.0;");
		expect(out.match(/PRODUCT_NAME = "My App";/g)).toHaveLength(2);
		expect(out).toContain("OTHER = 1.0;");
		expect(out).not.toContain("1.2.3");
	});

	it("defaults the product name", () => {
		expect(updateXcodeProject('PRODUCT_NAME = "x";', "1.0.0")).toBe(
			'PRODUCT_NAME = "Groupify YT Organize";',
		);
	});

	it("leaves content without matching keys untouched", () => {
		expect(updateXcodeProject("nothing here", "1.0.0")).toBe("nothing here");
	});
});
