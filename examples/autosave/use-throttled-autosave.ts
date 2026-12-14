import { useAsyncThrottler } from "@tanstack/react-pacer";
import { mutationOptions, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { getNoteService } from "~/services";
import { createSaveQueue, initialQueue, type SaveQueue } from "./save-queue";
import type { ThrottledAutosaveProps } from "./throttled-autosave-view";

export const saveInterval = 1000;

type SaveRequest = { text: string; revision: number };

type SaveNote = ReturnType<typeof getNoteService>["save"];
type SavedNote = Awaited<ReturnType<SaveNote>>;

export function saveNoteOptions(
	save: SaveNote,
	serverFails: boolean,
	onSuccess: (result: SavedNote) => void,
) {
	return mutationOptions({
		mutationFn: (request: SaveRequest) => save(request.text, serverFails),
		onSuccess,
	});
}

// Pacing an async mutation: while you type, Pacer starts a save at most once a
// second and never two at once, and the trailing call saves the last edit.
// Query owns the save itself; Pacer only decides when to call it.
//
// In 0.23.0, an edit made during a running save waits where cancel() can't
// reach it and isPending doesn't show it. So each request gets a revision:
// an edit is waiting until its save starts or Discard passes it, and the save
// function skips discarded revisions.
export function useThrottledAutosave(): ThrottledAutosaveProps {
	const [note, setNote] = useState<HTMLTextAreaElement | null>(null);
	const [text, setText] = useState("");
	const [edits, setEdits] = useState(0);
	const [serverFails, setServerFails] = useState(false);
	const [saved, setSaved] = useState<SavedNote>();
	const [saves, setSaves] = useState(0);
	const [snapshot, setSnapshot] = useState<SaveQueue>(initialQueue);
	const [queue] = useState(() => createSaveQueue(setSnapshot));

	const save = useMutation(
		saveNoteOptions(getNoteService().save, serverFails, (result) => {
			setSaved(result);
			setSaves((count) => count + 1);
		}),
	);

	const throttler = useAsyncThrottler(
		async (request: SaveRequest) => {
			if (queue.shouldSave(request.revision)) {
				await save.mutateAsync(request);
			}
		},
		{
			wait: saveInterval,
			// The mutation keeps the error; don't reject maybeExecute as well.
			onError: () => undefined,
			// Leaving the page saves the last edit instead of dropping it.
			onUnmount: (throttler: { flush: () => Promise<unknown> }) => {
				void throttler.flush();
			},
		},
	);

	const requestSave = (value: string) => {
		const revision = queue.enqueue();
		void throttler.maybeExecute({ text: value, revision });
	};

	const isSaving = save.isPending;
	const isWaiting =
		snapshot.kind === "requested" &&
		snapshot.revision > (save.variables?.revision ?? 0);
	// Flushing during a running save would start a second one beside it.
	const canSaveNow = isWaiting && !isSaving;

	return {
		text,
		saved,
		saves,
		edits,
		isWaiting,
		isSaving,
		canSaveNow,
		error: save.error?.message,
		serverFails,
		onChange: (value) => {
			setText(value);
			setEdits((count) => count + 1);
			requestSave(value);
		},
		onSaveNow: () => {
			if (canSaveNow) {
				void throttler.flush();
			}
		},
		// Drops every edit that hasn't started saving; a running save finishes.
		onDiscard: () => {
			throttler.cancel();
			queue.discard();
		},
		// Saves the note as it is now, once no other save is running. The alert
		// closes once the retry starts, so focus returns to the note.
		onRetry: () => {
			requestSave(text);
			if (!isSaving) {
				void throttler.flush();
			}
			note?.focus();
		},
		onServerFailsChange: setServerFails,
		noteRef: setNote,
	};
}
