import { describe, expect, it } from "bun:test";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { SidePanelApp } from "@/components/panel/sidepanel-app";
import { TooltipProvider } from "@/components/ui/tooltip";
import { createTestQueryClient, jsonResponse, mockFetch, wrapperFor } from "./helpers";

const user = { id: "u1", email: "ada@example.com", name: "Ada Lovelace" };
const groups = [
	{ id: "g1", name: "Music", channelCount: 1, parentId: null, icon: "", createdAt: "", updatedAt: "" },
	{ id: "g2", name: "Jazz", channelCount: 0, parentId: "g1", icon: "", createdAt: "", updatedAt: "" },
	{ id: "g3", name: "Science", channelCount: 0, parentId: null, icon: "", createdAt: "", updatedAt: "" },
];

function renderPanel(handler: Parameters<typeof mockFetch>[0]) {
	const fetchMock = mockFetch(handler);
	const Wrapper = wrapperFor(createTestQueryClient());
	render(
		<Wrapper>
			<TooltipProvider>
				<SidePanelApp />
			</TooltipProvider>
		</Wrapper>,
	);
	return fetchMock;
}

function signedIn(extra?: (url: string, init: RequestInit) => Response | undefined) {
	return (url: string, init: RequestInit) => {
		const custom = extra?.(url, init);
		if (custom) return custom;
		if (url.endsWith("/me")) return jsonResponse(user);
		if (url.includes("/api/v3/groups")) return jsonResponse({ data: groups, pagination: {} });
		if (url.includes("/api/v2/groups/g1"))
			return jsonResponse({
				data: {
					...groups[0],
					channels: [{ id: "c1", name: "Lofi Girl", url: "UC123", contentType: "youtube" }],
				},
			});
		return jsonResponse({ data: null });
	};
}

describe("SidePanelApp", () => {
	it("shows the sign-in screen when the session check fails", async () => {
		renderPanel(() => jsonResponse({ message: "Unauthorized" }, 401));
		expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Show password" })).toBeTruthy();
	});

	it("validates the login form before calling the API", async () => {
		const fetchMock = renderPanel(() => jsonResponse({ message: "Unauthorized" }, 401));
		await screen.findByRole("heading", { name: "Welcome back" });
		await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
		expect(await screen.findByText("Enter a valid email address")).toBeTruthy();
		expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/authorize"))).toBe(false);
	});

	it("lists root groups and expands a group into sub-groups and channels", async () => {
		renderPanel(signedIn());
		const music = await screen.findByRole("button", { name: /^Music/ });
		expect(screen.getByRole("button", { name: /^Science/ })).toBeTruthy();
		expect(screen.queryByRole("button", { name: /^Jazz/ })).toBeNull();

		await userEvent.click(music);
		expect(await screen.findByRole("button", { name: /^Jazz/ })).toBeTruthy();
		const link = await screen.findByRole("link", { name: /Lofi Girl/ });
		expect(link.getAttribute("href")).toBe("https://youtube.com/channel/UC123");
	});

	it("shows 'No channels yet' only for groups without sub-groups", async () => {
		const parentOnly = [
			{ id: "p1", name: "Animes", channelCount: 0, parentId: null, icon: "", createdAt: "", updatedAt: "" },
			{ id: "p2", name: "Winter", channelCount: 0, parentId: "p1", icon: "", createdAt: "", updatedAt: "" },
		];
		renderPanel((url) => {
			if (url.endsWith("/me")) return jsonResponse(user);
			if (url.includes("/api/v3/groups")) return jsonResponse({ data: parentOnly, pagination: {} });
			if (url.includes("/api/v2/groups/")) return jsonResponse({ data: { ...parentOnly[1], channels: [] } });
			return jsonResponse({ data: null });
		});
		await userEvent.click(await screen.findByRole("button", { name: /^Animes/ }));
		await screen.findByRole("button", { name: /^Winter/ });
		expect(screen.queryByText("No channels yet")).toBeNull();

		await userEvent.click(screen.getByRole("button", { name: /^Winter/ }));
		expect(await screen.findByText("No channels yet")).toBeTruthy();
	});

	it("filters groups from the search box", async () => {
		renderPanel(signedIn());
		await screen.findByRole("button", { name: /^Music/ });
		fireEvent.change(screen.getByRole("searchbox", { name: /Search groups/ }), {
			target: { value: "jaz" },
		});
		expect(await screen.findByRole("button", { name: /^Jazz/ })).toBeTruthy();
		expect(screen.queryByRole("button", { name: /^Science/ })).toBeNull();
	});

	it("asks for confirmation before deleting a group", async () => {
		const fetchMock = renderPanel(signedIn());
		await screen.findByRole("button", { name: /^Science/ });
		await userEvent.click(screen.getByRole("button", { name: "More actions for Science" }));
		await userEvent.click(await screen.findByRole("menuitem", { name: /Delete group/ }));

		const dialog = await screen.findByRole("alertdialog");
		expect(within(dialog).getByText("Delete group?")).toBeTruthy();
		await userEvent.click(within(dialog).getByRole("button", { name: "Delete group" }));

		await waitFor(() =>
			expect(
				fetchMock.mock.calls.some(
					([u, init]) => String(u).endsWith("/api/v2/groups/g3") && init?.method === "DELETE",
				),
			).toBe(true),
		);
	});
});

