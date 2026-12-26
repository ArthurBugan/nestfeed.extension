import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pkg from "../package.json";
import {
	buildFallback,
	FALLBACK_FILE,
	LOCALES_DIR,
	type LocaleMessage,
	serializeFallback,
} from "../scripts/i18n-fallback";

type Messages = Record<string, LocaleMessage>;

const read = (locale: string): Messages =>
	JSON.parse(readFileSync(join(LOCALES_DIR, locale, "messages.json"), "utf8"));

const LOCALES = readdirSync(LOCALES_DIR).sort();
const en = read("en");
const enKeys = Object.keys(en).sort();

/** Placeholder names used in a message (`$NAME$`), lower-cased like chrome.i18n. */
const tokens = (message: string) =>
	[...new Set([...message.matchAll(/\$([A-Za-z0-9_@]+)\$/g)].map((m) => m[1].toLowerCase()))].sort();

describe("locale files", () => {
	it("ships en (default_locale), pt_BR and es", () => {
		expect(LOCALES).toEqual(["en", "es", "pt_BR"]);
		expect(pkg.manifest.default_locale).toBe("en");
	});

	it("uses valid message names", () => {
		for (const key of enKeys) expect(key).toMatch(/^[A-Za-z0-9_]+$/);
	});

	it("describes every English message", () => {
		const missing = enKeys.filter((key) => !en[key].description?.trim());
		expect(missing).toEqual([]);
	});

	it("pairs every plural message (<key>_one / <key>_other)", () => {
		for (const key of enKeys) {
			const plural = key.match(/^(.*)_(one|other)$/);
			if (!plural) continue;
			const twin = `${plural[1]}_${plural[2] === "one" ? "other" : "one"}`;
			expect(enKeys).toContain(twin);
		}
	});

	for (const locale of LOCALES) {
		describe(locale, () => {
			const messages = read(locale);

			it("has exactly the English keys", () => {
				const keys = Object.keys(messages).sort();
				expect(keys.filter((key) => !en[key])).toEqual([]); // extra
				expect(enKeys.filter((key) => !messages[key])).toEqual([]); // missing
			});

			it("has no empty messages", () => {
				const empty = Object.keys(messages).filter((key) => !messages[key].message?.trim());
				expect(empty).toEqual([]);
			});

			it("uses the same placeholders as English", () => {
				for (const key of enKeys) {
					const entry = messages[key];
					if (!entry) continue;
					const reference = en[key];
					// Every $NAME$ used is defined, and the set matches English.
					expect({ key, used: tokens(entry.message) }).toEqual({ key, used: tokens(reference.message) });
					const defined = Object.keys(entry.placeholders ?? {}).sort();
					expect({ key, defined }).toEqual({ key, defined: Object.keys(reference.placeholders ?? {}).sort() });
					for (const [name, placeholder] of Object.entries(reference.placeholders ?? {})) {
						expect({ key, name, content: entry.placeholders?.[name]?.content }).toEqual({
							key,
							name,
							content: placeholder.content,
						});
					}
				}
			});

			it("declares its own locale tag for Intl", () => {
				expect(messages.locale.message).toBe(locale.replace("_", "-"));
			});
		});
	}

	it("keeps the bundled English fallback in sync (run `bun scripts/i18n-fallback.ts`)", () => {
		expect(readFileSync(FALLBACK_FILE, "utf8")).toBe(serializeFallback(buildFallback(en)));
	});
});

/* -------------------------------------------------------------------------- */
/* Usage                                                                      */
/* -------------------------------------------------------------------------- */

const ROOT = join(import.meta.dir, "..");
const SOURCE_DIRS = ["src", "hooks"];

function sourceFiles(dir: string): string[] {
	return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return sourceFiles(path);
		return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
	});
}

const sources = SOURCE_DIRS.flatMap(sourceFiles).map((file) => ({
	file,
	text: readFileSync(join(ROOT, file), "utf8"),
}));
const manifestSources = [readFileSync(join(ROOT, "package.json"), "utf8"), readFileSync(join(ROOT, "scripts/patch-manifest.ts"), "utf8")];

describe("message usage", () => {
	it("only calls t()/tp()/tParts() with existing keys", () => {
		const unknown: string[] = [];
		for (const { file, text } of sources) {
			if (file.endsWith(join("lib", "i18n.ts"))) continue; // the helpers themselves
			for (const match of text.matchAll(/\b(t|tp|tParts)\(\s*["'`]([^"'`]+)["'`]/g)) {
				const [, fn, key] = match;
				const ok = fn === "tp" ? !!en[`${key}_one`] && !!en[`${key}_other`] : !!en[key];
				if (!ok) unknown.push(`${file}: ${fn}("${key}")`);
			}
		}
		expect(unknown).toEqual([]);
	});

	it("uses every message", () => {
		// A key counts as used when it appears as a string literal in the source
		// (t("key"), or a key stored in a lookup table and passed to t() later),
		// as __MSG_key__ in the manifest, or as the base of a plural pair.
		const literals = new Set<string>();
		for (const { text } of sources)
			for (const match of text.matchAll(/["'`]([A-Za-z0-9_]+)["'`]/g)) literals.add(match[1]);
		const manifest = manifestSources.join("\n");
		const unused = enKeys.filter((key) => {
			const base = key.replace(/_(one|other)$/, "");
			return !literals.has(key) && !literals.has(base) && !manifest.includes(`__MSG_${key}__`);
		});
		expect(unused).toEqual([]);
	});
});
