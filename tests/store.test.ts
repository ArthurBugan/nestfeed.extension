import { beforeEach, describe, expect, it } from "bun:test";
import { useChannels, useCreateDialog, useEditDialog, useGroups } from "@/core/store";

describe("dialog stores", () => {
	beforeEach(() => {
		useCreateDialog.setState({ isOpen: false });
		useEditDialog.setState({ isOpen: false });
	});

	it("toggleOpen flips isOpen", () => {
		useCreateDialog.getState().toggleOpen();
		expect(useCreateDialog.getState().isOpen).toBe(true);
		useCreateDialog.getState().toggleOpen();
		expect(useCreateDialog.getState().isOpen).toBe(false);
	});

	it("create and edit dialogs are independent", () => {
		useEditDialog.getState().toggleOpen();
		expect(useEditDialog.getState().isOpen).toBe(true);
		expect(useCreateDialog.getState().isOpen).toBe(false);
	});
});

describe.each([
	["useGroups", useGroups],
	["useChannels", useChannels],
] as const)("%s store", (_name, store) => {
	beforeEach(() => store.setState({ items: [] }));

	it("add appends without mutating the previous array", () => {
		const before = store.getState().items;
		store.getState().add({ id: "1" });
		store.getState().add({ id: "2" });
		expect(store.getState().items).toEqual([{ id: "1" }, { id: "2" }]);
		expect(before).toEqual([]);
	});

	it("create replaces all items", () => {
		store.getState().add({ id: "old" });
		store.getState().create([{ id: "a" }, { id: "b" }]);
		expect(store.getState().items).toEqual([{ id: "a" }, { id: "b" }]);
	});

	it("remove filters by id", () => {
		store.getState().create([{ id: "a" }, { id: "b" }, { id: "c" }]);
		store.getState().remove("b");
		expect(store.getState().items.map((i) => i.id)).toEqual(["a", "c"]);
	});
});

it("group and channel stores do not share state", () => {
	useGroups.setState({ items: [] });
	useChannels.setState({ items: [] });
	useGroups.getState().add({ id: "g" });
	expect(useChannels.getState().items).toEqual([]);
});
