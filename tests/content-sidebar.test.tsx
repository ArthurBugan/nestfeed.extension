import { afterEach, describe, expect, it, mock } from "bun:test";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OPEN_GROUP_FEED_EVENT } from "@/components/content/lib/events";
import { buildGroupTree } from "@/components/content/lib/group-tree";
import { GroupRow } from "@/components/content/sidebar/group-row";
import {
	findGuideAnchor,
	findMiniGuideAnchor,
	mountKindOf,
	readMiniGuideStyle,
	requestGroupFeed,
	sectionDividers,
} from "@/components/content/sidebar/guide-dom";
import {
	ExpandedGroupsContext,
	useExpandedGroupsState,
} from "@/components/content/sidebar/use-expanded-groups";
import { ChannelsContext, channelsByGroupId } from "@/components/content/sidebar/use-sidebar-data";
import { compactCount } from "@/components/content/sidebar/yt-styles";
import type { Channel, Group } from "@/hooks/useQuery/useGroups";
import { createTestQueryClient, jsonResponse, mockFetch, wrapperFor } from "./helpers";

const html = (markup: string) => {
	const root = document.createElement("div");
	root.innerHTML = markup;
	return root;
};

afterEach(() => {
	document.body.innerHTML = "";
	localStorage.clear();
});

describe("findGuideAnchor", () => {
	it("mounts after the first guide section, as its own section", () => {
		const root = html(`<ytd-guide-renderer><div id="sections">
			<ytd-guide-section-renderer id="first"><div id="items"></div></ytd-guide-section-renderer>
			<ytd-guide-section-renderer id="second"></ytd-guide-section-renderer>
		</div></ytd-guide-renderer>`);
		const anchor = findGuideAnchor(root);
		expect(anchor?.element.id).toBe("first");
		expect(anchor?.insertPosition).toBe("afterend");
	});

	it("falls back to the end of the first item list, then to nothing", () => {
		const root = html(`<ytd-guide-renderer><div id="items"></div></ytd-guide-renderer>`);
		expect(findGuideAnchor(root)).toEqual({ element: root.querySelector("#items")!, insertPosition: "beforeend" });
		expect(findGuideAnchor(html("<div></div>"))).toBeNull();
	});
});

describe("findMiniGuideAnchor", () => {
	const mini = (entries: string) =>
		html(`<ytd-mini-guide-renderer><div id="items">${entries}</div></ytd-mini-guide-renderer>`);

	it("goes right after the Subscriptions entry", () => {
		const root = mini(`
			<ytd-mini-guide-entry-renderer id="home"><a href="/"></a></ytd-mini-guide-entry-renderer>
			<ytd-mini-guide-entry-renderer id="subs"><a href="/feed/subscriptions"></a></ytd-mini-guide-entry-renderer>
			<ytd-mini-guide-entry-renderer id="you"><a href="/feed/you"></a></ytd-mini-guide-entry-renderer>`);
		const anchor = findMiniGuideAnchor(root);
		expect(anchor?.element.id).toBe("subs");
		expect(anchor?.insertPosition).toBe("afterend");
		expect(mountKindOf(anchor?.element)).toBe("mini");
	});

	it("appends to the rail when Subscriptions is missing, and is null without a rail", () => {
		const root = mini(`<ytd-mini-guide-entry-renderer><a href="/"></a></ytd-mini-guide-entry-renderer>`);
		expect(findMiniGuideAnchor(root)?.insertPosition).toBe("beforeend");
		expect(findMiniGuideAnchor(html("<ytd-guide-renderer></ytd-guide-renderer>"))).toBeNull();
	});

	it("mirrors whether rail entries show labels", () => {
		const labelled = mini(`<ytd-mini-guide-entry-renderer></ytd-mini-guide-entry-renderer><span id="x"></span>`);
		const iconOnly = mini(`<ytd-mini-guide-entry-renderer no-labels></ytd-mini-guide-entry-renderer><span id="x"></span>`);
		expect(readMiniGuideStyle(labelled.querySelector("#x")).labels).toBe(true);
		expect(readMiniGuideStyle(iconOnly.querySelector("#x")).labels).toBe(false);
		expect(mountKindOf(html("<ytd-guide-renderer><i></i></ytd-guide-renderer>").querySelector("i"))).toBe("guide");
	});
});

describe("sectionDividers", () => {
	it("draws a line only where the neighbour doesn't already have one", () => {
		const root = html(`<div id="a"></div><div id="host"></div><div id="b"></div>`);
		document.body.appendChild(root);
		const host = root.querySelector("#host")!;
		expect(sectionDividers(host)).toEqual({ top: true, bottom: true });

		(root.querySelector("#a") as HTMLElement).style.borderBottom = "1px solid red";
		(root.querySelector("#b") as HTMLElement).style.borderTop = "1px solid red";
		expect(sectionDividers(host)).toEqual({ top: false, bottom: false });
	});

	it("has no bottom line when the section is last", () => {
		const root = html(`<div></div><div id="host"></div>`);
		document.body.appendChild(root);
		expect(sectionDividers(root.querySelector("#host"))).toEqual({ top: true, bottom: false });
	});
});

describe("requestGroupFeed", () => {
	it("dispatches the open-group-feed event and reports whether it was handled", () => {
		const seen: string[] = [];
		const listener = (event: Event) => seen.push((event as CustomEvent).detail.groupId);
		document.addEventListener(OPEN_GROUP_FEED_EVENT, listener);
		expect(requestGroupFeed("g1")).toBe(false);

		const handler = (event: Event) => event.preventDefault();
		document.addEventListener(OPEN_GROUP_FEED_EVENT, handler);
		expect(requestGroupFeed("g2")).toBe(true);

		document.removeEventListener(OPEN_GROUP_FEED_EVENT, listener);
		document.removeEventListener(OPEN_GROUP_FEED_EVENT, handler);
		expect(seen).toEqual(["g1", "g2"]);
	});
});

describe("helpers", () => {
	it("maps channels per group, keeping 'not included' distinct from 'empty'", () => {
		const map = channelsByGroupId([
			{ id: "a", channels: [] },
			{ id: "b" },
		] as unknown as Group[]);
		expect(map.get("a")).toEqual([]);
		expect(map.has("b")).toBe(true);
		expect(map.get("b")).toBeUndefined();
	});

	it("compacts large counts", () => {
		expect(compactCount(7)).toBe("7");
		expect(compactCount(1200)).toBe("1.2K");
		expect(compactCount(3000)).toBe("3K");
		expect(compactCount(25_400)).toBe("25K");
	});
});

describe("GroupRow", () => {
	const channel = (id: string, name: string): Channel => ({
		id,
		name,
		channelId: `@${name.toLowerCase()}`,
		contentType: "youtube",
		createdAt: "",
		updatedAt: "",
	});
	const groups: Group[] = [
		{ id: "g1", name: "Science & Technology", channelCount: 2, createdAt: "", updatedAt: "" },
	];

	function Expanded({ children }: { children: React.ReactNode }) {
		return (
			<ExpandedGroupsContext.Provider value={useExpandedGroupsState()}>{children}</ExpandedGroupsContext.Provider>
		);
	}

	function renderRow(channels: Map<string, Channel[] | undefined>, list: Group[] = groups) {
		const Wrapper = wrapperFor(createTestQueryClient());
		const [node] = buildGroupTree(list);
		return render(
			<Wrapper>
				<ChannelsContext.Provider value={channels}>
					<Expanded>
						<GroupRow node={node} />
					</Expanded>
				</ChannelsContext.Provider>
			</Wrapper>,
		);
	}

	it("shows the full name as a tooltip and the channel count", () => {
		renderRow(new Map([["g1", []]]));
		expect(document.querySelector('[title="Science & Technology"]')).toBeTruthy();
		expect(screen.getByText("2")).toBeTruthy();
	});

	it("expands with the chevron using channels from the list, without another request", async () => {
		const fetchMock = mockFetch();
		renderRow(new Map([["g1", [channel("c1", "Veritasium"), channel("c2", "Fireship")]]]));
		fireEvent.click(screen.getByRole("button", { name: "Expand Science & Technology" }));
		expect(await screen.findByText("Veritasium")).toBeTruthy();
		expect(screen.getByText("Fireship").closest("a")?.getAttribute("href")).toBe("https://www.youtube.com/@fireship");
		expect(fetchMock).not.toHaveBeenCalled();
		expect(JSON.parse(localStorage.getItem("nestfeed:sidebar-expanded") ?? "[]")).toEqual(["g1"]);
	});

	it("falls back to fetching the group when the list did not include channels", async () => {
		const fetchMock = mockFetch((url) =>
			jsonResponse({ data: { ...groups[0], channels: [channel("c9", "Kurzgesagt")] } }),
		);
		renderRow(new Map([["g1", undefined]]));
		fireEvent.click(screen.getByRole("button", { name: "Expand Science & Technology" }));
		expect(await screen.findByText("Kurzgesagt")).toBeTruthy();
		expect(String(fetchMock.mock.calls[0][0])).toContain("/api/v2/groups/g1");
	});

	it("clicking the name opens the group feed when a listener handles it", () => {
		const listener = mock((event: Event) => event.preventDefault());
		document.addEventListener(OPEN_GROUP_FEED_EVENT, listener);
		renderRow(new Map([["g1", [channel("c1", "Veritasium")]]]));
		fireEvent.click(screen.getByText("Science & Technology"));
		document.removeEventListener(OPEN_GROUP_FEED_EVENT, listener);

		expect(listener).toHaveBeenCalledTimes(1);
		expect((listener.mock.calls[0][0] as CustomEvent).detail).toEqual({ groupId: "g1" });
		expect(screen.queryByText("Veritasium")).toBeNull();
	});

	it("fetches the group when the list embeds no channels but the count says it has some", async () => {
		const fetchMock = mockFetch(() =>
			jsonResponse({ data: { ...groups[0], channels: [channel("c7", "Veritasium")] } }),
		);
		renderRow(new Map([["g1", []]]));
		fireEvent.click(screen.getByRole("button", { name: "Expand Science & Technology" }));
		expect(await screen.findByText("Veritasium")).toBeTruthy();
		expect(String(fetchMock.mock.calls[0][0])).toContain("/api/v2/groups/g1");
	});

	it("an empty group has no chevron and ignores a stale expanded state", () => {
		localStorage.setItem("nestfeed:sidebar-expanded", JSON.stringify(["e1"]));
		const empty: Group[] = [{ id: "e1", name: "Useful links", channelCount: 0, createdAt: "", updatedAt: "" }];
		renderRow(new Map([["e1", []]]), empty);
		expect(screen.getByText("Useful links")).toBeTruthy();
		expect(screen.queryByRole("button", { name: /Expand|Collapse/ })).toBeNull();
		expect(screen.queryByText(/No channels yet|Adicione canais/)).toBeNull();
	});

	it("a parent group without channels of its own still expands into its sub-groups", async () => {
		const tree: Group[] = [
			{ id: "p1", name: "Animes", channelCount: 0, createdAt: "", updatedAt: "" },
			{ id: "p2", name: "Winter", channelCount: 0, parentId: "p1", createdAt: "", updatedAt: "" },
		];
		renderRow(new Map([["p1", []], ["p2", []]]), tree);
		fireEvent.click(screen.getByRole("button", { name: "Expand Animes" }));
		expect(await screen.findByText("Winter")).toBeTruthy();
		expect(screen.queryByText(/No channels yet/)).toBeNull();
	});

	it("clicking the name expands the group when nothing handles the feed event", async () => {
		renderRow(new Map([["g1", [channel("c1", "Veritasium")]]]));
		await act(async () => {
			fireEvent.click(screen.getByText("Science & Technology"));
		});
		await waitFor(() => expect(screen.getByText("Veritasium")).toBeTruthy());
	});
});
