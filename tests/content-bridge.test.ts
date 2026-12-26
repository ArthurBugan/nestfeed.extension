import { afterEach, describe, expect, it } from "bun:test";
import { askBridge, isBridgeReady } from "@/components/content/channel-actions/bridge";
import { identifyChannel } from "@/components/content/channel-actions/bridge-identify";
import { BRIDGE_ATTRIBUTE, BRIDGE_EVENT, encodeBridgeValue } from "@/components/content/channel-actions/card-channel";

const UC = "UCSJ4gkVC6NrvII8umztf0Ow";

const rendererData = {
	metadata: {
		lockupMetadataViewModel: {
			metadata: {
				contentMetadataViewModel: {
					metadataRows: [
						{
							metadataParts: [
								{
									text: {
										content: "Lofi Girl",
										commandRuns: [
											{
												onTap: {
													innertubeCommand: {
														browseEndpoint: { browseId: UC, canonicalBaseUrl: "/@LofiGirl" },
													},
												},
											},
										],
									},
								},
							],
						},
					],
				},
			},
		},
	},
};

type Expando = Element & Record<string, unknown>;
const expando = (el: Element) => el as unknown as Expando;

afterEach(() => {
	document.documentElement.removeAttribute("data-nestfeed-bridge");
	document.body.innerHTML = "";
});

describe("identifyChannel", () => {
	it("reads renderer data from several expando shapes", () => {
		const el = expando(document.createElement("yt-lockup-view-model"));
		el.componentProps = { data: rendererData };
		expect(identifyChannel(el)).toMatchObject({ id: UC, url: "/@LofiGirl" });

		const legacy = expando(document.createElement("ytd-video-renderer"));
		legacy.__data = { data: rendererData };
		expect(identifyChannel(legacy).id).toBe(UC);
	});

	it("reads the channel page metadata for headers", () => {
		const browse = expando(document.createElement("ytd-browse"));
		browse.data = {
			metadata: {
				channelMetadataRenderer: {
					externalId: UC,
					vanityChannelUrl: "http://www.youtube.com/@LofiGirl",
					title: "Lofi Girl",
					avatar: { thumbnails: [{ url: "https://yt3.ggpht.com/a" }] },
				},
			},
		};
		const header = document.createElement("yt-page-header-view-model");
		browse.appendChild(header);
		expect(identifyChannel(header)).toEqual({
			id: UC,
			url: "/@LofiGirl",
			avatar: "https://yt3.ggpht.com/a",
			name: "Lofi Girl",
		});
	});

	it("answers {} for unknown or hostile data instead of throwing", () => {
		const el = expando(document.createElement("div"));
		expect(identifyChannel(el)).toEqual({});
		Object.defineProperty(el, "data", {
			get() {
				throw new Error("nope");
			},
		});
		expect(identifyChannel(el)).toEqual({});
		expect(identifyChannel({} as never)).toEqual({});
	});
});

describe("askBridge", () => {
	it("returns null when there is no bridge and no Xray waiver (Chrome/Safari, not injected)", () => {
		expect(isBridgeReady()).toBe(false);
		expect(askBridge(document.createElement("div"))).toBeNull();
	});

	it("uses the main-world bridge when it is running", () => {
		document.documentElement.setAttribute("data-nestfeed-bridge", "1");
		const listener = (event: Event) =>
			(event.target as Element).setAttribute(BRIDGE_ATTRIBUTE, encodeBridgeValue({ id: UC }));
		document.addEventListener(BRIDGE_EVENT, listener, true);
		try {
			const el = document.createElement("div");
			document.body.appendChild(el);
			expect(askBridge(el)).toEqual({ id: UC });
			expect(el.hasAttribute(BRIDGE_ATTRIBUTE)).toBe(false);
		} finally {
			document.removeEventListener(BRIDGE_EVENT, listener, true);
		}
	});

	it("Firefox: reads the page data through wrappedJSObject when the bridge is absent", () => {
		const el = expando(document.createElement("yt-lockup-view-model"));
		// Simulates the Xray waiver: the page's expandos live on a separate object.
		const page = Object.assign(document.createElement("yt-lockup-view-model"), {
			componentProps: { data: rendererData },
		});
		el.wrappedJSObject = page;
		expect(askBridge(el)).toEqual({ id: UC, url: "/@LofiGirl" });
	});

	it("Firefox: a throwing wrappedJSObject degrades to null", () => {
		const el = document.createElement("div");
		Object.defineProperty(el, "wrappedJSObject", {
			get() {
				throw new Error("dead object");
			},
		});
		expect(askBridge(el)).toBeNull();
	});
});
