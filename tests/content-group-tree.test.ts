import { describe, expect, it } from "bun:test";
import {
	buildGroupTree,
	filterGroups,
	flattenGroupTree,
	searchKey,
} from "@/components/content/lib/group-tree";
import type { Group } from "@/hooks/useQuery/useGroups";

const group = (id: string, name: string, extra: Partial<Group> = {}): Group => ({
	id,
	name,
	createdAt: "2026-01-01",
	updatedAt: "2026-01-01",
	channelCount: 0,
	...extra,
});

describe("buildGroupTree", () => {
	it("returns [] for missing data", () => {
		expect(buildGroupTree(undefined)).toEqual([]);
		expect(buildGroupTree([])).toEqual([]);
	});

	it("nests children under parents and keeps API order", () => {
		const tree = buildGroupTree([
			group("a", "Music"),
			group("b", "Rock", { parentId: "a" }),
			group("c", "Tech"),
			group("d", "Jazz", { parentId: "a" }),
		]);
		expect(tree.map((n) => n.id)).toEqual(["a", "c"]);
		expect(tree[0].children.map((n) => n.id)).toEqual(["b", "d"]);
	});

	it("promotes orphans and breaks parent cycles instead of dropping groups", () => {
		const tree = buildGroupTree([
			group("x", "Orphan", { parentId: "missing" }),
			group("p", "P", { parentId: "q" }),
			group("q", "Q", { parentId: "p" }),
		]);
		const all = flattenGroupTree(tree).map((n) => n.id).sort();
		expect(all).toEqual(["p", "q", "x"]);
	});

	it("applies defaults for icon and channel count", () => {
		const [node] = buildGroupTree([
			group("a", "A", { icon: "", channelCount: 0, channels: [{ id: "1" } as never, { id: "2" } as never] }),
		]);
		expect(node.icon).toBe("lucide:folder-kanban");
		expect(node.channelCount).toBe(2);
	});
});

describe("flattenGroupTree / filterGroups", () => {
	const flat = flattenGroupTree(
		buildGroupTree([
			group("a", "Música"),
			group("b", "Rock", { parentId: "a" }),
			group("c", "Tech"),
		]),
	);

	it("flattens depth-first with depth", () => {
		expect(flat.map((g) => [g.id, g.depth])).toEqual([
			["a", 0],
			["b", 1],
			["c", 0],
		]);
	});

	it("filters case- and accent-insensitively", () => {
		expect(filterGroups(flat, "MUSICA").map((g) => g.id)).toEqual(["a"]);
		expect(filterGroups(flat, "  ").length).toBe(3);
		expect(searchKey(" Éclair ")).toBe("eclair");
	});
});
