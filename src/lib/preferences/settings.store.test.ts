import { afterEach, expect, test } from "vitest";
import { initialState, useSettingsStore } from "./settings.store";
import { setViewer } from "./viewer-storage";

afterEach(() => {
	localStorage.clear();
	useSettingsStore.setState(initialState);
});

test("hydrates a viewer's version-one settings and defaults invalid fields independently", () => {
	localStorage.setItem("app:settings:first", JSON.stringify({ state: { view: "board" }, version: 1 }));
	setViewer("first");
	expect(useSettingsStore.getState()).toMatchObject({ taskView: "board", detailsOpen: false });
	localStorage.setItem("app:settings:second", JSON.stringify({
		state: { taskView: "unexpected", detailsOpen: true }, version: 2,
	}));
	setViewer("second");
	expect(useSettingsStore.getState()).toMatchObject({ taskView: "list", detailsOpen: true });
	setViewer("third");
	expect(useSettingsStore.getState()).toMatchObject(initialState);
});
