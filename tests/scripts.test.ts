import { describe, expect, it } from "bun:test";
import { patchManifest } from "../scripts/patch-manifest";
import { updateXcodeProject } from "../scripts/update-xcode";

const base = () => ({
	name: "dev name",
	version: "0.0.1",
	action: { default_popup: "popup.html", default_title: "T" },
	side_panel: { default_path: "sidepanel.html" },
	permissions: ["storage"],
});

describe("patchManifest", () => {
	it("chrome: sets name/version and removes the action popup", () => {
		const m = patchManifest("chrome", base(), "2.0.0");
		expect(m.name).toBe("Nestfeed Youtube Organize");
		expect(m.version).toBe("2.0.0");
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
		expect(m.sidebar_action).toEqual({ default_panel: "sidepanel.html" });
		expect(m.browser_action).toEqual({
			default_icon: "i.png",
			default_title: "Nestfeed Youtube Organize",
		});
	});

	it("firefox: creates browser_action when missing", () => {
		const m = patchManifest("firefox", base(), "2.0.0");
		expect(m.browser_action).toEqual({ default_title: "Nestfeed Youtube Organize" });
	});

	it("safari: uses the short name, drops side_panel and forces the popup", () => {
		const m = patchManifest("safari", { ...base(), action: { default_title: "T" } }, "3.1.0");
		expect(m.name).toBe("Nestfeed YT Organize");
		expect(m.side_panel).toBeUndefined();
		expect(m.action).toEqual({ default_title: "T", default_popup: "popup.html" });
		expect(m.version).toBe("3.1.0");
	});

	it("does not mutate the input manifest", () => {
		const input = base();
		const snapshot = structuredClone(input);
		patchManifest("chrome", input, "9.9.9");
		patchManifest("safari", input, "9.9.9");
		expect(input).toEqual(snapshot);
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
