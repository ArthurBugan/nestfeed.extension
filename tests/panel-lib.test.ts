import { describe, expect, it } from "bun:test";
import {
	getErrorMessage,
	getInitials,
	hostnameOf,
	normalizeUrl,
	searchable,
} from "@/components/panel/lib/format";
import {
	buildGroupTree,
	DEFAULT_GROUP_ICON,
	filterGroups,
	getParentPath,
	normalizeGroups,
	type PanelGroup,
} from "@/components/panel/lib/group-tree";
import type { Group } from "@/hooks/useQuery/useGroups";

const g = (id: string, parentId: string | null = null, name = id): PanelGroup => ({
	id,
	name,
	icon: DEFAULT_GROUP_ICON,
	channelCount: 0,
	parentId,
});

describe("normalizeUrl", () => {
	it("adds https:// when the scheme is missing", () => {
		expect(normalizeUrl("example.com/a")).toBe("https://example.com/a");
	});
	it("keeps http(s) URLs and trims whitespace", () => {
		expect(normalizeUrl("  http://example.com  ")).toBe("http://example.com/");
	});
	it("rejects empty, non-web and host-less input", () => {
		expect(normalizeUrl("")).toBeNull();
		expect(normalizeUrl("ftp://example.com")).toBeNull();
		expect(normalizeUrl("javascript:alert(1)")).toBeNull();
		expect(normalizeUrl("not a url")).toBeNull();
		expect(normalizeUrl("foo")).toBeNull();
	});
});

describe("format helpers", () => {
	it("builds initials from name or email", () => {
		expect(getInitials("Ada Lovelace", "a@x.dev")).toBe("AL");
		expect(getInitials("ada", null)).toBe("A");
		expect(getInitials("", "zed@x.dev")).toBe("Z");
		expect(getInitials(undefined, undefined)).toBe("?");
	});
	it("normalizes text for accent-insensitive search", () => {
		expect(searchable("  Música ")).toBe("musica");
		expect(searchable(undefined)).toBe("");
	});
	it("extracts hostnames without www", () => {
		expect(hostnameOf("https://www.example.com/x")).toBe("example.com");
		expect(hostnameOf("nope")).toBe("nope");
	});
	it("reads messages from ApiError-like objects", () => {
		expect(getErrorMessage({ message: "Boom", status: 500 }, "fallback")).toBe("Boom");
		expect(getErrorMessage(null, "fallback")).toBe("fallback");
		expect(getErrorMessage({ message: "" }, "fallback")).toBe("fallback");
	});
});

describe("group tree", () => {
	it("applies defaults when normalizing API groups", () => {
		const [group] = normalizeGroups([
			{ id: "1", name: "A", createdAt: "", updatedAt: "", channelCount: undefined as unknown as number } as Group,
		]);
		expect(group).toEqual({
			id: "1",
			name: "A",
			icon: DEFAULT_GROUP_ICON,
			category: undefined,
			channelCount: 0,
			parentId: null,
		});
		expect(normalizeGroups(undefined)).toEqual([]);
	});

	it("nests children under parents and keeps API order", () => {
		const tree = buildGroupTree([g("a"), g("b"), g("a1", "a"), g("a2", "a"), g("a1x", "a1")]);
		expect(tree.map((n) => n.id)).toEqual(["a", "b"]);
		expect(tree[0].children.map((n) => n.id)).toEqual(["a1", "a2"]);
		expect(tree[0].children[0].children[0]).toMatchObject({ id: "a1x", depth: 2 });
	});

	it("treats orphans as roots and breaks parent cycles", () => {
		const tree = buildGroupTree([g("orphan", "missing"), g("x", "y"), g("y", "x")]);
		const ids = (nodes: ReturnType<typeof buildGroupTree>): string[] =>
			nodes.flatMap((n) => [n.id, ...ids(n.children)]);
		expect(tree[0].id).toBe("orphan");
		expect(ids(tree).sort()).toEqual(["orphan", "x", "y"]);
	});

	it("filters by name or category, case and accent insensitive", () => {
		const groups = [g("1", null, "Música"), { ...g("2", null, "Tech"), category: "Science" }, g("3", null, "Other")];
		expect(filterGroups(groups, "musi").map((x) => x.id)).toEqual(["1"]);
		expect(filterGroups(groups, "science").map((x) => x.id)).toEqual(["2"]);
		expect(filterGroups(groups, "  ")).toHaveLength(3);
	});

	it("builds the ancestor path", () => {
		const groups = [g("a", null, "Root"), g("b", "a", "Mid"), g("c", "b", "Leaf")];
		expect(getParentPath(groups[2], groups)).toBe("Root / Mid");
		expect(getParentPath(groups[0], groups)).toBe("");
	});
});
