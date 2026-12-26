import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { formatNumber, resetI18nCache, t, tp, tParts, uiLocale } from "@/lib/i18n";
import { LOCALES_DIR, type LocaleMessage, resolvePlaceholders } from "../scripts/i18n-fallback";

const g = globalThis as unknown as { chrome: Record<string, unknown> };

/** A chrome.i18n stand-in serving one locale's messages.json, like the browser does. */
function installLocale(locale: string, uiLanguage: string) {
	const messages: Record<string, LocaleMessage> = JSON.parse(
		readFileSync(join(LOCALES_DIR, locale, "messages.json"), "utf8"),
	);
	g.chrome.i18n = {
		getUILanguage: () => uiLanguage,
		getMessage: (key: string, subs?: string | string[]) => {
			const entry = messages[key];
			if (!entry) return "";
			const list = subs === undefined ? [] : Array.isArray(subs) ? subs : [subs];
			return resolvePlaceholders(entry).replace(/\$(\$|\d)/g, (_, n: string) =>
				n === "$" ? "$" : (list[Number(n) - 1] ?? ""),
			);
		},
	};
	resetI18nCache();
}

afterEach(() => {
	delete g.chrome.i18n;
	resetI18nCache();
});

describe("t (English fallback, no chrome.i18n)", () => {
	it("returns the English message", () => {
		expect(t("sidebarHeading")).toBe("My groups");
		expect(uiLocale()).toBe("en");
	});

	it("fills placeholders from substitutions", () => {
		expect(t("addPageAddedTo", ["example.com", "Reading"])).toBe("example.com was added to Reading.");
		expect(t("quickAddAddedTo", "Music")).toBe("Added to Music");
		expect(t("moveRejectDepth", 3)).toBe("Groups can be nested at most 3 levels deep.");
	});

	it("keeps `$` in substituted values", () => {
		expect(t("quickAddAddedTo", "$1 deals")).toBe("Added to $1 deals");
	});

	it("falls back when chrome.i18n returns an empty string or throws", () => {
		g.chrome.i18n = { getMessage: () => "", getUILanguage: () => "en-US" };
		expect(t("commonUndo")).toBe("Undo");
		g.chrome.i18n = {
			getMessage: () => {
				throw new Error("Extension context invalidated.");
			},
		};
		expect(t("commonUndo")).toBe("Undo");
	});
});

describe("tp", () => {
	it("picks _one / _other with English plural rules", () => {
		expect(tp("channelsCount", 1)).toBe("1 channel");
		expect(tp("channelsCount", 0)).toBe("0 channels");
		expect(tp("channelsCount", 1234)).toBe("1,234 channels");
	});

	it("passes extra substitutions after the count", () => {
		expect(tp("feedLoadingProgress", 12, ["5"])).toBe("Loading 5 of 12 channels");
	});

	it("accepts a preformatted count", () => {
		expect(tp("feedViews", 2_600_000, [], "2.6M")).toBe("2.6M views");
	});
});

describe("tParts", () => {
	it("splits around substitutions so rich nodes can be placed", () => {
		const node = { bold: "Cooking" };
		expect(tParts("quickAddCreate", [node])).toEqual(["Create “", node, "”"]);
	});
});

describe("with chrome.i18n", () => {
	it("serves Brazilian Portuguese with pt-BR plurals and numbers", () => {
		installLocale("pt_BR", "pt-BR");
		expect(t("sidebarHeading")).toBe("Meus grupos");
		expect(uiLocale()).toBe("pt-BR");
		expect(tp("channelsCount", 1)).toBe("1 canal");
		expect(tp("channelsCount", 1234)).toBe("1.234 canais");
		expect(t("quickAddAddedTo", "Música")).toBe("Adicionado a Música");
	});

	it("serves Spanish and keeps the browser's region for formatting", () => {
		installLocale("es", "es-MX");
		expect(t("sidebarHeading")).toBe("Mis grupos");
		expect(uiLocale()).toBe("es-MX");
		expect(tp("videosCount", 2)).toBe("2 videos");
		expect(formatNumber(1234567)).toBe("1,234,567");
	});

	it("formats like the messages shown when the UI language has no translation", () => {
		// A French browser gets the English messages (default_locale), so English plurals.
		installLocale("en", "fr-FR");
		expect(uiLocale()).toBe("en");
		expect(tp("channelsCount", 0)).toBe("0 channels");
	});
});
