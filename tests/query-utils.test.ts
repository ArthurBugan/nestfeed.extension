import { describe, expect, it } from "bun:test";
import { queryClient } from "@/hooks/utils/queryClient";
import { queryKeys } from "@/hooks/utils/queryKeys";

describe("queryKeys", () => {
	it("builds static and id-based keys", () => {
		expect(queryKeys.users()).toEqual(["users"]);
		expect(queryKeys.user("1")).toEqual(["user", "1"]);
		expect(queryKeys.posts()).toEqual(["posts"]);
		expect(queryKeys.post(2)).toEqual(["post", 2]);
		expect(queryKeys.auth()).toEqual(["auth"]);
		expect(queryKeys.group("g")).toEqual(["group", "g"]);
		expect(queryKeys.channel("c")).toEqual(["channel", "c"]);
		expect(queryKeys.anime("a")).toEqual(["anime", "a"]);
	});

	it.each(["groups", "channels", "animes"] as const)(
		"%s key omits params when absent and appends them otherwise",
		(name) => {
			expect(queryKeys[name]()).toEqual([name]);
			expect(queryKeys[name]({ page: 2, search: "x" })).toEqual([
				name,
				{ page: 2, search: "x" },
			]);
		},
	);

	it("list keys share a prefix so invalidating the root matches param variants", () => {
		const root = queryKeys.channels();
		const variant = queryKeys.channels({ groupId: "g1" });
		expect(variant.slice(0, root.length)).toEqual(root);
	});
});

describe("queryClient", () => {
	it("uses a 5 minute staleTime and 2 retries by default", () => {
		const defaults = queryClient.getDefaultOptions().queries;
		expect(defaults?.staleTime).toBe(5 * 60 * 1000);
		expect(defaults?.retry).toBe(2);
	});
});
