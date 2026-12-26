import { describe, expect, it, mock } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { flattenGroupTree, buildGroupTree } from "@/components/content/lib/group-tree";
import { EMPTY_CHANNEL } from "@/components/content/lib/youtube";
import { QuickAddPanel, type QuickAddPanelProps } from "@/components/content/quick-add/quick-add-panel";
import type { Channel } from "@/hooks/useQuery/useGroups";

const groups = flattenGroupTree(
	buildGroupTree([
		{ id: "g1", name: "Music", channelCount: 3, createdAt: "", updatedAt: "" },
		{ id: "g2", name: "Tech", channelCount: 1, createdAt: "", updatedAt: "" },
	]),
);

const channel = { ...EMPTY_CHANNEL, ucId: "UC_x5XG1OV2P6uZZ5FSM9Ttw", channelId: "UC_x5XG1OV2P6uZZ5FSM9Ttw", channelName: "Creator" };

function setup(overrides: Partial<QuickAddPanelProps> = {}) {
	const props: QuickAddPanelProps = {
		channel,
		groups,
		memberships: new Map([["g2", { id: "rec-1" } as Channel]]),
		pending: new Set(),
		isLoading: false,
		isError: false,
		isCreating: false,
		onRetry: mock(),
		onToggle: mock(),
		onCreate: mock(async () => true),
		onClose: mock(),
		...overrides,
	};
	render(<QuickAddPanel {...props} />);
	return { props, input: screen.queryByRole("combobox") as HTMLInputElement };
}

describe("QuickAddPanel", () => {
	it("lists groups with their membership state", () => {
		setup();
		const options = screen.getAllByRole("option");
		expect(options.map((o) => o.textContent)).toEqual(["Music3", "Tech1"]);
		expect(options[0].getAttribute("aria-selected")).toBe("false");
		expect(options[1].getAttribute("aria-selected")).toBe("true");
		expect(screen.getByText("Saved in 1 group")).toBeTruthy();
	});

	it("toggles the highlighted group with the keyboard", () => {
		const { props, input } = setup();
		fireEvent.keyDown(input, { key: "ArrowDown" });
		expect(input.getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[1].id);
		fireEvent.keyDown(input, { key: "Enter" });
		expect(props.onToggle).toHaveBeenCalledWith(expect.objectContaining({ id: "g2" }));
	});

	it("toggles on click", () => {
		const { props } = setup();
		fireEvent.click(screen.getByText("Music"));
		expect(props.onToggle).toHaveBeenCalledWith(expect.objectContaining({ id: "g1" }));
	});

	it("filters and offers to create a missing group", async () => {
		const { props, input } = setup();
		fireEvent.change(input, { target: { value: "Cooking" } });
		const options = screen.getAllByRole("option");
		expect(options).toHaveLength(1);
		expect(options[0].textContent).toContain("Cooking");
		await act(async () => {
			fireEvent.keyDown(input, { key: "Enter" });
		});
		expect(props.onCreate).toHaveBeenCalledWith("Cooking");
		// The field is cleared once the group was created.
		expect(input.value).toBe("");
	});

	it("does not offer to create a group that already exists", () => {
		const { input } = setup();
		fireEvent.change(input, { target: { value: "music" } });
		expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Music3"]);
	});

	it("explains when the channel could not be detected", () => {
		setup({ channel: EMPTY_CHANNEL });
		expect(screen.queryByRole("combobox")).toBeNull();
	});
});
