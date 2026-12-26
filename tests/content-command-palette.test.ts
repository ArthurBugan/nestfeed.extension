import { describe, expect, it } from "bun:test";
import { fuzzyMatch, highlightRuns, matchFields, normalize } from "@/components/content/command-palette/fuzzy";
import {
	buildChannelItems,
	buildGroupItems,
	buildSections,
	pushRecent,
	rankItems,
	sectionJump,
	type ActionItem,
} from "@/components/content/command-palette/items";
import {
	createSequenceDetector,
	formatShortcut,
	isEditableElement,
	isPaletteShortcut,
	isTypingTarget,
	navAction,
} from "@/components/content/command-palette/keys";
import { buildGroupTree } from "@/components/content/lib/group-tree";
import type { Channel, Group } from "@/hooks/useQuery/useGroups";

const group = (id: string, name: string, extra: Partial<Group> = {}): Group => ({
	id,
	name,
	createdAt: "2026-01-01",
	updatedAt: "2026-01-01",
	channelCount: 0,
	...extra,
});
const channel = (id: string, name: string, channelId: string, extra: Partial<Channel> = {}): Channel => ({
	id,
	name,
	channelId,
	url: channelId,
	createdAt: "2026-01-01",
	updatedAt: "2026-01-01",
	...extra,
});

const key = (k: string, mods: Partial<Record<"altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "repeat", boolean>> = {}, code?: string) => ({
	key: k,
	code,
	altKey: false,
	ctrlKey: false,
	metaKey: false,
	shiftKey: false,
	...mods,
});

describe("fuzzyMatch", () => {
	it("matches everything with an empty query", () => {
		expect(fuzzyMatch("  ", "Music")).toEqual({ score: 0, indices: [] });
	});

	it("ranks exact > prefix > word start > substring > subsequence", () => {
		const exact = fuzzyMatch("jazz", "Jazz")!.score;
		const prefix = fuzzyMatch("jazz", "Jazzy Beats")!.score;
		const word = fuzzyMatch("jazz", "Smooth Jazz")!.score;
		const inner = fuzzyMatch("azz", "Smooth Jazz")!.score;
		const sub = fuzzyMatch("smjz", "Smooth Jazz")!.score;
		expect(exact).toBeGreaterThan(prefix);
		expect(prefix).toBeGreaterThan(word);
		expect(word).toBeGreaterThan(inner);
		expect(inner).toBeGreaterThan(sub);
	});

	it("is case and accent insensitive and maps indices to the original", () => {
		const m = fuzzyMatch("cafe", "Le Café")!;
		expect(m.indices).toEqual([3, 4, 5, 6]);
		expect(normalize("Ação").text).toBe("acao");
	});

	it("prefers word-boundary subsequences", () => {
		const m = fuzzyMatch("st", "Science & Tech")!;
		expect(m.indices).toEqual([0, 10]);
	});

	it("rejects scattered noise and non-subsequences", () => {
		expect(fuzzyMatch("xyz", "Music")).toBeNull();
		expect(fuzzyMatch("aeiu", "late nightmare grumpus")).toBeNull();
	});

	it("highlights runs", () => {
		expect(highlightRuns("Jazz", [0, 1])).toEqual([
			{ text: "Ja", match: true },
			{ text: "zz", match: false },
		]);
	});
});

describe("matchFields", () => {
	it("matches tokens across fields", () => {
		const m = matchFields("music jazz", [{ text: "Jazz" }, { text: "Music" }]);
		expect(m).not.toBeNull();
		expect(m!.indices[0]).toEqual([0, 1, 2, 3]);
		expect(m!.indices[1]).toEqual([0, 1, 2, 3, 4]);
	});
	it("fails when a token matches nothing", () => {
		expect(matchFields("music rock", [{ text: "Jazz" }, { text: "Music" }])).toBeNull();
	});
});

const groups = [
	group("g1", "Animes", { channels: [channel("c1", "Crunchy", "UCaaaaaaaaaaaaaaaaaaaaaa")] }),
	group("g2", "Winter 2026", { parentId: "g1", channels: [channel("c2", "Crunchy again", "UCaaaaaaaaaaaaaaaaaaaaaa"), channel("c3", "Handle Guy", "@handle")] }),
	group("g3", "Music", { channels: [channel("c4", "A site", "https://example.com", { contentType: "website" })] }),
];

describe("buildGroupItems / buildChannelItems", () => {
	const tree = buildGroupTree(groups);
	it("builds parent paths", () => {
		const items = buildGroupItems(tree);
		expect(items.map((g) => g.path)).toEqual(["Animes", "Animes › Winter 2026", "Music"]);
		expect(items[1].ancestors).toEqual(["Animes"]);
		expect(items[0].subgroupCount).toBe(1);
	});
	it("dedupes channels across groups and keeps every group name", () => {
		const items = buildChannelItems(tree);
		expect(items).toHaveLength(3);
		const crunchy = items.find((c) => c.href.includes("UCaaaa"))!;
		expect(crunchy.groups).toEqual(["Animes", "Winter 2026"]);
		expect(crunchy.external).toBe(false);
		expect(items.find((c) => c.name === "Handle Guy")!.href).toBe("https://www.youtube.com/@handle");
		expect(items.find((c) => c.name === "A site")!.external).toBe(true);
	});
	it("finds nested groups by parent path", () => {
		const ranked = rankItems(buildGroupItems(tree), "animes winter");
		expect(ranked[0].item.kind === "group" && ranked[0].item.id).toBe("g2");
		const ranked2 = rankItems(buildGroupItems(tree), "anim");
		// The group named "Animes" beats its child that only matches via the path.
		expect(ranked2.map((r) => (r.item as { id: string }).id)).toEqual(["g1", "g2"]);
	});
});

describe("buildSections", () => {
	const tree = buildGroupTree(groups);
	const actions: ActionItem[] = [
		{ kind: "action", key: "action:manage-groups", id: "manage-groups", label: "Manage groups on Nestfeed" },
	];
	const input = { groups: buildGroupItems(tree), channels: buildChannelItems(tree), actions };
	it("shows recents first for an empty query, without duplicates", () => {
		const sections = buildSections({ ...input, query: "", recents: ["group:g3", "missing", "action:manage-groups"] });
		expect(sections.map((s) => s.id)).toEqual(["recent", "groups"]);
		expect(sections[0].items.map((r) => r.item.key)).toEqual(["group:g3", "action:manage-groups"]);
		expect(sections[1].items.map((r) => r.item.key)).toEqual(["group:g1", "group:g2"]);
	});
	it("orders Groups, Channels, Actions for a query", () => {
		const sections = buildSections({ ...input, query: "m", recents: [] });
		expect(sections.map((s) => s.id)).toEqual(["groups", "channels", "actions"]);
		expect(buildSections({ ...input, query: "handle", recents: [] }).map((s) => s.id)).toEqual(["channels"]);
	});
	it("jumps between sections and wraps", () => {
		const sections = buildSections({ ...input, query: "", recents: ["group:g3"] });
		// recent: 1 item, actions: 1, groups: 2
		expect(sectionJump(sections, 0, 1)).toBe(1);
		expect(sectionJump(sections, 1, 1)).toBe(2);
		expect(sectionJump(sections, 3, 1)).toBe(0);
		expect(sectionJump(sections, 0, -1)).toBe(2);
	});
	it("pushRecent dedupes and caps", () => {
		expect(pushRecent(["a", "b", "c"], "b", 3)).toEqual(["b", "a", "c"]);
		expect(pushRecent(["a", "b", "c"], "d", 3)).toEqual(["d", "a", "b"]);
	});
});

describe("key guards", () => {
	it("recognizes Alt/Option+G by physical key only without other modifiers", () => {
		expect(isPaletteShortcut(key("©", { altKey: true }, "KeyG"))).toBe(true);
		expect(isPaletteShortcut(key("g", { altKey: true, metaKey: true }, "KeyG"))).toBe(false);
		expect(isPaletteShortcut(key("g", {}, "KeyG"))).toBe(false);
	});

	it("detects g g within the timeout only", () => {
		const seq = createSequenceDetector(800);
		expect(seq(key("g"), false, 0)).toBe(false);
		expect(seq(key("g"), false, 500)).toBe(true);
		expect(seq(key("g"), false, 600)).toBe(false);
		expect(seq(key("g"), false, 2000)).toBe(false);
		expect(seq(key("x"), false, 2100)).toBe(false);
		expect(seq(key("g"), false, 2200)).toBe(false);
		expect(seq(key("g", { repeat: true }), false, 2300)).toBe(false);
		expect(seq(key("g"), false, 2400)).toBe(false);
		expect(seq(key("g"), true, 2500)).toBe(false); // typing resets
		expect(seq(key("g"), false, 2600)).toBe(false);
		expect(seq(key("g", { shiftKey: true }), false, 2700)).toBe(false);
	});

	it("treats text fields and contenteditable as typing targets", () => {
		const input = document.createElement("input");
		const checkbox = document.createElement("input");
		checkbox.type = "checkbox";
		const div = document.createElement("div");
		div.setAttribute("contenteditable", "true");
		const plain = document.createElement("div");
		expect(isEditableElement(input)).toBe(true);
		expect(isEditableElement(checkbox)).toBe(false);
		expect(isEditableElement(div)).toBe(true);
		expect(isEditableElement(plain)).toBe(false);
		expect(isEditableElement(document.createElement("textarea"))).toBe(true);
		expect(isTypingTarget({ composedPath: () => [div, plain, document] })).toBe(true);
		expect(isTypingTarget({ composedPath: () => [plain, document] })).toBe(false);
	});

	it("finds focused fields inside shadow roots", () => {
		const host = document.createElement("div");
		document.body.appendChild(host);
		const root = host.attachShadow({ mode: "open" });
		const field = document.createElement("textarea");
		root.appendChild(field);
		field.focus();
		expect(isTypingTarget({ composedPath: () => [] })).toBe(true);
		host.remove();
	});

	it("maps navigation keys", () => {
		expect(navAction(key("ArrowDown"))).toBe("next");
		expect(navAction(key("Tab", { shiftKey: true }))).toBe("prevSection");
		expect(navAction(key("Enter", { shiftKey: true }))).toBe("activateAlt");
		expect(navAction(key("Enter"))).toBe("activate");
		expect(navAction(key("Escape"))).toBe("close");
		expect(navAction(key("k"))).toBeNull();
	});

	it("formats shortcuts per platform", () => {
		expect(formatShortcut("Alt+G", true)).toBe("⌥G");
		expect(formatShortcut("Alt+Shift+G", false)).toBe("Alt+Shift+G");
		expect(formatShortcut("⌥G", true)).toBe("⌥G");
		expect(formatShortcut("", true)).toBe("");
	});
});
