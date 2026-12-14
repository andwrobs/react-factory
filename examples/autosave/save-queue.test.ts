import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { discardSaves, enqueueSave, initialQueue } from "./save-queue";
import { saveNoteOptions } from "./use-throttled-autosave";

it("keeps discarded revisions behind a new edit", () => {
	const first = enqueueSave(initialQueue);
	const second = enqueueSave(first);
	const discarded = discardSaves(second);
	expect(discardSaves(discarded)).toBe(discarded);
	expect(enqueueSave(discarded)).toEqual({
		kind: "requested",
		revision: 3,
		discardedThrough: 2,
	});
	expect(first.revision).toBe(1);
});

it("reports a saved note only after the retry succeeds", async () => {
	const note = { text: "draft", savedAt: 42 };
	const save = vi
		.fn()
		.mockRejectedValueOnce(new Error("offline"))
		.mockResolvedValueOnce(note);
	const request = { text: note.text, revision: 1 };
	const saved = vi.fn();
	const observer = new MutationObserver(
		new QueryClient(),
		saveNoteOptions(save, true, saved),
	);
	await expect(observer.mutate(request)).rejects.toThrow("offline");

	observer.setOptions(saveNoteOptions(save, false, saved));
	await expect(observer.mutate(request)).resolves.toEqual(note);
	expect(saved).toHaveBeenCalledOnce();
	expect(saved.mock.calls[0]?.[0]).toEqual(note);
	expect(save.mock.calls).toEqual([
		["draft", true],
		["draft", false],
	]);
});
