import { describe, expect, it } from "bun:test";
import { setIconLoader } from "@/components/content/lib/icon-svg";
import {
	channelFromOembed,
	channelFromPath,
	decodeBridgeValue,
	encodeBridgeValue,
	findChannelInData,
	getCardVideoHref,
	getCardVideoId,
	isChannelPath,
	readCardChannel,
	readHeaderChannel,
	sameIdentity,
} from "@/components/content/channel-actions/card-channel";
import { createAddButton, createBadge, renderAddButton, renderBadge } from "@/components/content/channel-actions/card-dom";
import { badgeDescription, badgeLabel, buildChannelIndex } from "@/components/content/channel-actions/channel-index";
import { getBadgeSlot, getThumbnailSlot, isIgnoredCard } from "@/components/content/channel-actions/selectors";
import { buildGroupTree, flattenGroupTree } from "@/components/content/lib/group-tree";

const UC = "UCSJ4gkVC6NrvII8umztf0Ow";
const UC2 = "UCHnyfMqiRRG1u-2MsSQLbXA";

function html(markup: string) {
	const el = document.createElement("div");
	el.innerHTML = markup;
	return el.firstElementChild as Element;
}

// Trimmed from youtube.com: watch-page related video (byline is plain text).
const RELATED_LOCKUP = `<yt-lockup-view-model><div>
	<a href="/watch?v=jfKfPfyJRdk" class="ytLockupViewModelContentImage"><yt-thumbnail-view-model><img src="https://i.ytimg.com/vi/x/hq.jpg"></yt-thumbnail-view-model></a>
	<div class="ytLockupViewModelMetadata"><yt-lockup-metadata-view-model>
		<h3><a href="/watch?v=jfKfPfyJRdk">lofi hip hop radio</a></h3>
		<yt-content-metadata-view-model><div class="ytContentMetadataViewModelMetadataRow"><span>Lofi Girl</span><span role="img" aria-label="Verified"></span></div>
		<div class="ytContentMetadataViewModelMetadataRow"><span>6.5K watching</span></div></yt-content-metadata-view-model>
	</yt-lockup-metadata-view-model></div></div></yt-lockup-view-model>`;

// Search result (Polymer renderer with channel links).
const SEARCH_VIDEO = `<ytd-video-renderer><div id="dismissible">
	<ytd-thumbnail><a id="thumbnail" href="/watch?v=h_eoe--f5Jk&pp=x"><img src="https://i.ytimg.com/vi/h/hq.jpg"></a></ytd-thumbnail>
	<div id="channel-info"><a href="/@kurzgesagt"><img src="//yt3.ggpht.com/avatar=s68"></a>
	<ytd-channel-name><div id="text-container"><yt-formatted-string id="text"><a href="/@kurzgesagt">Kurzgesagt – In a Nutshell</a></yt-formatted-string></div></ytd-channel-name></div>
	</div></ytd-video-renderer>`;

describe("channel page paths", () => {
	it("recognises channel pages only", () => {
		for (const path of ["/@veritasium", "/@veritasium/videos", `/channel/${UC}`, "/c/Foo/about", "/user/bar"])
			expect(isChannelPath(path)).toBe(true);
		for (const path of ["/", "/watch", "/results", "/feed/subscriptions", "/shorts/abc", "/channel/nope"])
			expect(isChannelPath(path)).toBe(false);
	});

	it("extracts the identity encoded in the path", () => {
		expect(channelFromPath("/@VeriTasium/videos")).toEqual({ ucId: null, handle: "@veritasium" });
		expect(channelFromPath(`/channel/${UC}/featured`)).toEqual({ ucId: UC, handle: null });
		expect(channelFromPath("/c/legacy")).toEqual({ ucId: null, handle: null });
	});
});

describe("findChannelInData", () => {
	it("finds the first channel browse endpoint and avatar", () => {
		const data = {
			contentId: "jfKfPfyJRdk",
			onTap: { innertubeCommand: { watchEndpoint: { videoId: "jfKfPfyJRdk" } } },
			metadata: {
				image: {
					decoratedAvatarViewModel: {
						avatar: { avatarViewModel: { image: { sources: [{ url: "https://yt3.ggpht.com/abc=s68" }] } } },
						rendererContext: {
							commandContext: {
								onTap: {
									innertubeCommand: {
										clickTrackingParams: "UCEPBbIhMIi_SYmqHxmAMVIzweAB12CAgsygEEnS4Urg==",
										browseEndpoint: { browseId: UC, canonicalBaseUrl: "/@LofiGirl" },
									},
								},
							},
						},
					},
				},
			},
		};
		expect(findChannelInData(data)).toEqual({ id: UC, url: "/@LofiGirl", avatar: "https://yt3.ggpht.com/abc=s68" });
	});

	it("ignores non-channel browse ids and survives cycles and limits", () => {
		const data: Record<string, unknown> = { browseEndpoint: { browseId: "VLPL123" } };
		data.self = data;
		expect(findChannelInData(data)).toEqual({});
		const deep = { a: { b: { c: { browseEndpoint: { browseId: UC } } } } };
		expect(findChannelInData(deep, { maxDepth: 2 })).toEqual({});
		expect(findChannelInData(deep).id).toBe(UC);
	});
});

describe("bridge values", () => {
	it("round-trips and validates", () => {
		expect(decodeBridgeValue(encodeBridgeValue({ id: UC, url: "/@x" }))).toEqual({ id: UC, url: "/@x" });
		expect(decodeBridgeValue('{"id":"not-a-uc"}')).toEqual({});
		expect(decodeBridgeValue("{oops")).toBeNull();
		expect(decodeBridgeValue(null)).toBeNull();
	});
});

describe("readCardChannel", () => {
	it("reads search results from their channel links", () => {
		const card = html(SEARCH_VIDEO);
		const info = readCardChannel(card);
		expect(info.handle).toBe("@kurzgesagt");
		expect(info.ucId).toBeNull();
		expect(info.channelId).toBe("@kurzgesagt");
		expect(info.channelName).toBe("Kurzgesagt – In a Nutshell");
		expect(info.thumbnail).toBe("https://yt3.ggpht.com/avatar=s68");
		expect(getCardVideoId(card)).toBe("h_eoe--f5Jk");
	});

	it("uses the bridge for related lockups without links", () => {
		const card = html(RELATED_LOCKUP);
		expect(readCardChannel(card).channelId).toBe("");
		const info = readCardChannel(card, { id: UC, url: "/@LofiGirl", avatar: "https://yt3.ggpht.com/a" });
		expect(info).toMatchObject({ ucId: UC, handle: "@lofigirl", channelId: UC, channelName: "Lofi Girl", thumbnail: "https://yt3.ggpht.com/a" });
		expect(getCardVideoHref(card)).toBe("/watch?v=jfKfPfyJRdk");
	});

	it("parses shorts links", () => {
		expect(getCardVideoId(html(`<div><a href="/shorts/abc123">x</a></div>`))).toBe("abc123");
		expect(getCardVideoId(html(`<div></div>`))).toBeNull();
	});
});

describe("readHeaderChannel", () => {
	const header = html(`<yt-page-header-view-model>
		<img src="https://yt3.googleusercontent.com/ve=s160">
		<h1><span>Veritasium<span></span></span></h1>
		<yt-content-metadata-view-model><span>@veritasium</span><span>21.5M</span></yt-content-metadata-view-model>
	</yt-page-header-view-model>`);

	it("combines the path, header text and a matching bridge answer", () => {
		const info = readHeaderChannel(header, "/@veritasium/videos", { id: UC2, url: "/@veritasium" });
		expect(info).toMatchObject({ ucId: UC2, handle: "@veritasium", channelName: "Veritasium", channelId: UC2 });
		expect(info.thumbnail).toBe("https://yt3.googleusercontent.com/ve=s160");
	});

	it("ignores a stale bridge answer for another channel", () => {
		const info = readHeaderChannel(header, "/@veritasium", { id: UC, url: "/@lofigirl" });
		expect(info.ucId).toBeNull();
		expect(info.channelId).toBe("@veritasium");
	});

	it("reads the handle from the header on legacy /c/ urls", () => {
		expect(readHeaderChannel(header, "/c/veritasium").handle).toBe("@veritasium");
	});
});

describe("sameIdentity / oEmbed", () => {
	it("compares ids before handles", () => {
		expect(sameIdentity({ ucId: UC, handle: "@a" }, { ucId: UC, handle: "@b" })).toBe(true);
		expect(sameIdentity({ ucId: UC, handle: null }, { ucId: UC2, handle: null })).toBe(false);
		expect(sameIdentity({ ucId: null, handle: "@a" }, { ucId: UC, handle: "@a" })).toBe(true);
		expect(sameIdentity(null, { ucId: UC, handle: null })).toBe(false);
	});

	it("reads the author from oEmbed", () => {
		expect(channelFromOembed({ author_name: "Lofi Girl", author_url: "https://www.youtube.com/@LofiGirl" })).toEqual({
			ucId: null,
			handle: "@lofigirl",
			channelName: "Lofi Girl",
			channelUrl: "https://www.youtube.com/@LofiGirl",
		});
		expect(channelFromOembed({ author_url: "https://example.com" })).toBeNull();
		expect(channelFromOembed(null)).toBeNull();
	});
});

describe("channel index", () => {
	const groups = flattenGroupTree(
		buildGroupTree([
			{ id: "g1", name: "Music", icon: "lucide:music", channelCount: 1, createdAt: "", updatedAt: "", channels: [{ id: "c1", name: "Lofi", channelId: UC, url: UC, createdAt: "", updatedAt: "" }] },
			{ id: "g2", name: "Science", channelCount: 2, createdAt: "", updatedAt: "", channels: [
				{ id: "c2", name: "Veritasium", channelId: UC2, url: UC2, createdAt: "", updatedAt: "" },
				{ id: "c3", name: "Lofi", channelId: "@LofiGirl", url: "https://www.youtube.com/@LofiGirl", createdAt: "", updatedAt: "" },
			] },
		]),
	);
	const index = buildChannelIndex(groups);

	it("looks channels up by id and by handle", () => {
		expect(index.lookup({ ucId: UC2, handle: null }).map((g) => g.id)).toEqual(["g2"]);
		expect(index.lookup({ ucId: UC, handle: "@lofigirl" }).map((g) => g.id)).toEqual(["g1", "g2"]);
		expect(index.lookup({ ucId: UC, handle: null }).map((g) => g.id)).toEqual(["g1"]);
		expect(index.lookup({ ucId: null, handle: "@nobody" })).toEqual([]);
		expect(index.lookup(null)).toEqual([]);
	});

	it("changes version when memberships change", () => {
		expect(buildChannelIndex(groups).version).toBe(index.version);
		expect(buildChannelIndex(groups.slice(1)).version).not.toBe(index.version);
	});

	it("labels badges", () => {
		const [music, science] = index.lookup({ ucId: UC, handle: "@lofigirl" });
		expect(badgeLabel([])).toBe("");
		expect(badgeLabel([music])).toBe("Music");
		expect(badgeLabel([music, science])).toBe("2 groups");
		expect(badgeDescription([music, science])).toBe("In Music, Science. Edit Nestfeed groups");
	});
});

describe("selectors", () => {
	it("finds thumbnail and badge slots in both renderer generations", () => {
		const lockup = html(RELATED_LOCKUP);
		expect(getThumbnailSlot(lockup)?.className).toBe("ytLockupViewModelContentImage");
		const lockupSlot = getBadgeSlot(lockup);
		expect(lockupSlot?.position).toBe("beforeend");
		expect(lockupSlot?.element.textContent).toContain("Lofi Girl");

		const video = html(SEARCH_VIDEO);
		expect(getThumbnailSlot(video)?.id).toBe("thumbnail");
		expect(getBadgeSlot(video)).toMatchObject({ position: "afterend" });
		expect(getBadgeSlot(video)?.element.tagName).toBe("YTD-CHANNEL-NAME");
	});

	it("skips cards inside the player and Shorts shelves", () => {
		const root = html(`<div><div id="movie_player"><yt-lockup-view-model></yt-lockup-view-model></div><yt-lockup-view-model></yt-lockup-view-model></div>`);
		const [inPlayer, normal] = Array.from(root.querySelectorAll("yt-lockup-view-model"));
		expect(isIgnoredCard(inPlayer)).toBe(true);
		expect(isIgnoredCard(normal)).toBe(false);
	});
});

describe("card controls", () => {
	const music = { id: "g1", name: "Music", icon: "lucide:music" };

	it("renders badges and hides them when not saved", async () => {
		const requested: string[] = [];
		setIconLoader(async (url) => {
			requested.push(url);
			return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>';
		});
		const badge = createBadge(() => {});
		renderBadge(badge, [music], false);
		expect(badge.host.hidden).toBe(false);
		expect(badge.button.textContent).toBe("Music");
		// Inline SVG (YouTube's CSP blocks third-party <img> sources).
		await new Promise((r) => setTimeout(r, 0));
		expect(requested[0]).toContain("lucide/music.svg");
		expect(badge.button.querySelector(".icon > svg")).toBeTruthy();
		expect(badge.button.querySelector("img")).toBeNull();
		setIconLoader(null);
		renderBadge(badge, [], false);
		expect(badge.host.hidden).toBe(true);
	});

	it("swallows clicks so the card link doesn't navigate", () => {
		let activated = 0;
		const control = createAddButton(() => activated++);
		renderAddButton(control, []);
		expect(control.button.getAttribute("aria-label")).toBe("Add channel to a Nestfeed group");
		const link = document.createElement("a");
		let reachedLink = false;
		link.addEventListener("click", () => (reachedLink = true));
		link.appendChild(control.host);
		const event = new MouseEvent("click", { bubbles: true, cancelable: true, composed: true });
		control.button.dispatchEvent(event);
		expect(activated).toBe(1);
		expect(reachedLink).toBe(false);
		expect(event.defaultPrevented).toBe(true);
		renderAddButton(control, [music]);
		expect(control.button.hasAttribute("data-saved")).toBe(true);
	});
});
