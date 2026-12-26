import { afterEach, describe, expect, it } from "bun:test";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { FeedLinks, LINKS_COLLAPSED } from "@/components/content/group-feed/feed-links";
import { GroupFeedView } from "@/components/content/group-feed/group-feed-view";
import { getFeedChannels } from "@/components/content/group-feed/feed-utils";
import { getChannelHref } from "@/components/content/lib/channel-url";
import {
	getCustomLinks,
	isCustomLink,
	isYouTubeChannel,
	toCustomLink,
} from "@/components/content/lib/custom-link";
import { buildGroupTree } from "@/components/content/lib/group-tree";
import { LinkFavicon } from "@/components/content/link-favicon";
import { GroupRow } from "@/components/content/sidebar/group-row";
import {
	ExpandedGroupsContext,
	useExpandedGroupsState,
} from "@/components/content/sidebar/use-expanded-groups";
import { ChannelsContext } from "@/components/content/sidebar/use-sidebar-data";
import type { Channel, Group } from "@/hooks/useQuery/useGroups";
import { createTestQueryClient, jsonResponse, mockFetch, wrapperFor } from "./helpers";

const UC = "UCsBjURrPoezykLs9EqgamOA";

const entry = (over: Partial<Channel>): Channel => ({
	id: over.id ?? Math.random().toString(36).slice(2),
	name: "x",
	channelId: "",
	createdAt: "",
	updatedAt: "",
	...over,
});

const site = (id: string, name: string, url: string, thumbnail?: string) =>
	entry({ id, name, url, channelId: url, contentType: "website", thumbnail });
const yt = (id: string, name: string, channelId = `@${name.toLowerCase()}`) =>
	entry({ id, name, channelId, url: channelId, contentType: "youtube" });

afterEach(() => {
	document.body.innerHTML = "";
	localStorage.clear();
	location.hash = "";
});

describe("isCustomLink", () => {
	it("tells saved pages and other platforms from YouTube channels", () => {
		expect(isCustomLink(site("1", "MDN", "https://developer.mozilla.org"))).toBe(true);
		expect(isCustomLink(entry({ contentType: "anime", url: "one-piece" }))).toBe(true);
		expect(isCustomLink(entry({ contentType: "YouTube", channelId: UC }))).toBe(false);
		// Quick-add saved YouTube channels without a contentType.
		expect(isCustomLink(entry({ channelId: UC }))).toBe(false);
		expect(isCustomLink(entry({ channelId: "@fireship" }))).toBe(false);
		expect(isCustomLink(entry({ url: "https://www.youtube.com/@fireship" }))).toBe(false);
		expect(isCustomLink(entry({ url: "https://m.youtube.com/channel/" + UC }))).toBe(false);
		// ...but a bare record that plainly points to another site is a link.
		expect(isCustomLink(entry({ url: "https://news.ycombinator.com/" }))).toBe(true);
		expect(isYouTubeChannel(entry({ url: "https://news.ycombinator.com/" }))).toBe(false);
	});

	it("is what the YouTube feed and the channel links use", () => {
		const legacyLink = entry({ name: "HN", url: "https://news.ycombinator.com/@someone" });
		expect(getFeedChannels([legacyLink, yt("a", "Jazz")]).map((c) => c.key)).toEqual(["@jazz"]);
		expect(getChannelHref(legacyLink)).toEqual({ href: "https://news.ycombinator.com/@someone", external: true });
	});
});

describe("toCustomLink / getCustomLinks", () => {
	it("builds display data with favicon candidates", () => {
		expect(toCustomLink(site("1", "MDN Web Docs", "https://www.developer.mozilla.org/en-US/"))).toEqual({
			id: "1",
			name: "MDN Web Docs",
			href: "https://www.developer.mozilla.org/en-US/",
			domain: "developer.mozilla.org",
			icons: ["https://www.developer.mozilla.org/favicon.ico"],
		});
		const withThumb = toCustomLink(site("2", "", "example.com/page", "https://cdn.example.com/icon.png"));
		expect(withThumb).toMatchObject({
			name: "example.com",
			href: "https://example.com/page",
			icons: ["https://cdn.example.com/icon.png", "https://example.com/favicon.ico"],
		});
		expect(toCustomLink(site("3", "x", "https://x.dev", "javascript:alert(1)"))?.icons).toEqual([
			"https://x.dev/favicon.ico",
		]);
		expect(toCustomLink(yt("4", "Jazz"))).toBeNull();
		expect(toCustomLink(entry({ contentType: "crunchyroll", channelId: "GR123" }))).toBeNull();
	});

	it("keeps order and drops YouTube channels and duplicate URLs", () => {
		const links = getCustomLinks([
			site("1", "MDN", "https://developer.mozilla.org"),
			yt("2", "Fireship", UC),
			site("3", "HN", "https://news.ycombinator.com"),
			site("4", "MDN again", "https://developer.mozilla.org/"),
		]);
		expect(links.map((l) => l.name)).toEqual(["MDN", "HN"]);
	});
});

describe("LinkFavicon", () => {
	it("walks the candidates and ends on the globe fallback", () => {
		render(<LinkFavicon icons={["https://a.test/x.png", "https://a.test/favicon.ico"]} />);
		const holder = document.querySelector("[data-link-favicon]")!;
		expect(holder.querySelector("img")?.getAttribute("src")).toBe("https://a.test/x.png");
		expect(holder.querySelector("img")?.getAttribute("referrerpolicy")).toBe("no-referrer");
		fireEvent.error(holder.querySelector("img")!);
		expect(holder.querySelector("img")?.getAttribute("src")).toBe("https://a.test/favicon.ico");
		fireEvent.error(holder.querySelector("img")!);
		expect(holder.getAttribute("data-link-favicon")).toBe("fallback");
		expect(holder.querySelector("img")).toBeNull();
		expect(holder.querySelector("svg")).toBeTruthy();
	});
});

describe("GroupRow with custom links", () => {
	function Expanded({ children }: { children: React.ReactNode }) {
		return (
			<ExpandedGroupsContext.Provider value={useExpandedGroupsState()}>{children}</ExpandedGroupsContext.Provider>
		);
	}
	function renderRow(list: Group[], channels: Map<string, Channel[] | undefined>) {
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

	it("a group with only links is expandable and lists them as new-tab links", async () => {
		const fetchMock = mockFetch();
		// channelCount 0: an API that only counts YouTube channels must not hide the links.
		renderRow(
			[{ id: "r1", name: "Reading", channelCount: 0, createdAt: "", updatedAt: "" }],
			new Map([
				[
					"r1",
					[
						site("l1", "MDN Web Docs", "https://developer.mozilla.org"),
						site("l2", "Hacker News", "https://news.ycombinator.com"),
					],
				],
			]),
		);
		fireEvent.click(screen.getByRole("button", { name: "Expand Reading" }));
		const mdn = (await screen.findByText("MDN Web Docs")).closest("a")!;
		expect(mdn.getAttribute("href")).toBe("https://developer.mozilla.org/");
		expect(mdn.getAttribute("target")).toBe("_blank");
		expect(mdn.getAttribute("rel")).toBe("noopener noreferrer");
		expect(mdn.getAttribute("title")).toBe("MDN Web Docs — developer.mozilla.org");
		expect(mdn.hasAttribute("data-custom-link")).toBe(true);
		expect(mdn.querySelector("[data-link-favicon] img")?.getAttribute("src")).toBe(
			"https://developer.mozilla.org/favicon.ico",
		);
		expect(within(mdn).getByText("(opens in a new tab)")).toBeTruthy();
		expect(screen.getByText("Hacker News")).toBeTruthy();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("a mixed group keeps its YouTube channels in place, next to its links", async () => {
		renderRow(
			[{ id: "m1", name: "Mixed", channelCount: 2, createdAt: "", updatedAt: "" }],
			new Map([["m1", [yt("c1", "Fireship"), site("l1", "MDN", "https://developer.mozilla.org")]]]),
		);
		fireEvent.click(screen.getByRole("button", { name: "Expand Mixed" }));
		const channel = (await screen.findByText("Fireship")).closest("a")!;
		expect(channel.getAttribute("href")).toBe("https://www.youtube.com/@fireship");
		expect(channel.getAttribute("target")).toBeNull();
		expect(channel.hasAttribute("data-custom-link")).toBe(false);
		expect(screen.getByText("MDN").closest("a")?.getAttribute("target")).toBe("_blank");
		const names = [...document.querySelectorAll("a")].map((a) => a.textContent);
		expect(names[0]).toContain("Fireship");
		expect(names[1]).toContain("MDN");
	});
});

describe("FeedLinks", () => {
	const many = Array.from({ length: LINKS_COLLAPSED + 3 }, (_, i) =>
		toCustomLink(site(`l${i}`, `Site ${i}`, `https://site${i}.test`))!,
	);

	it("renders nothing without links", () => {
		const { container } = render(<FeedLinks links={[]} />);
		expect(container.innerHTML).toBe("");
	});

	it("shows cards with title, domain and a new-tab link, and expands past the first rows", () => {
		render(<FeedLinks links={many} />);
		expect(screen.getByRole("heading", { name: "Links" })).toBeTruthy();
		expect(screen.getByText(`${many.length} links`)).toBeTruthy();
		const region = screen.getByRole("region", { name: "Links" });
		expect(within(region).getAllByRole("link")).toHaveLength(LINKS_COLLAPSED);
		const first = within(region).getAllByRole("link")[0];
		expect(first.getAttribute("href")).toBe("https://site0.test/");
		expect(first.getAttribute("rel")).toBe("noopener noreferrer");
		expect(first.getAttribute("target")).toBe("_blank");
		expect(within(first).getByText("site0.test")).toBeTruthy();

		const toggle = screen.getByRole("button", { name: `Show all (${many.length})` });
		expect(toggle.getAttribute("aria-expanded")).toBe("false");
		fireEvent.click(toggle);
		expect(within(region).getAllByRole("link")).toHaveLength(many.length);
		expect(screen.getByRole("button", { name: "Show less" }).getAttribute("aria-expanded")).toBe("true");
	});
});

describe("GroupFeedView with custom links", () => {
	const now = new Date().toISOString();
	const groups = [
		{ id: "r1", name: "Reading", icon: "lucide:book", channelCount: 1, parentId: null, createdAt: now, updatedAt: now },
		{ id: "r2", name: "Deep dives", icon: "lucide:book", channelCount: 1, parentId: "r1", createdAt: now, updatedAt: now },
	];
	const channels: Record<string, Channel[]> = {
		r1: [site("l1", "MDN Web Docs", "https://developer.mozilla.org")],
		r2: [site("l2", "Hacker News", "https://news.ycombinator.com")],
	};

	function renderFeed(groupId: string) {
		const fetchMock = mockFetch((url) => {
			const u = new URL(url, "http://localhost:3000");
			if (u.pathname.endsWith("/api/v3/groups"))
				return jsonResponse({
					data: groups.map((g) => ({ ...g, channels: channels[g.id] })),
					pagination: { page: 1, limit: 100, total: groups.length, totalPages: 1 },
				});
			const match = u.pathname.match(/groups\/(r\d)$/);
			if (match) return jsonResponse({ data: { ...groups.find((g) => g.id === match[1]), channels: channels[match[1]] } });
			return new Response("not found", { status: 404 });
		});
		const Wrapper = wrapperFor(createTestQueryClient());
		render(
			<Wrapper>
				<GroupFeedView groupId={groupId} onClose={() => {}} />
			</Wrapper>,
		);
		return fetchMock;
	}

	it("a links-only group shows its links (subgroups included) instead of the empty state", async () => {
		const fetchMock = renderFeed("r1");
		const region = await screen.findByRole("region", { name: "Links" });
		await waitFor(() => expect(within(region).getAllByRole("link")).toHaveLength(2));
		expect(within(region).getByText("MDN Web Docs")).toBeTruthy();
		expect(within(region).getByText("Hacker News")).toBeTruthy();
		expect(screen.queryByText("No YouTube channels in this group yet")).toBeNull();
		// Header summary and section count.
		expect(screen.getAllByText("2 links")).toHaveLength(2);
		// No YouTube channel, so no RSS feed was requested.
		expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/feeds/videos.xml"))).toBe(false);
	});

	it("a group with neither channels nor links still shows the empty state", async () => {
		channels.r2 = [];
		const saved = channels.r1;
		channels.r1 = [];
		try {
			renderFeed("r1");
			expect(await screen.findByText("No YouTube channels in this group yet")).toBeTruthy();
			expect(screen.queryByRole("region", { name: "Links" })).toBeNull();
		} finally {
			channels.r1 = saved;
			channels.r2 = [site("l2", "Hacker News", "https://news.ycombinator.com")];
		}
	});
});
