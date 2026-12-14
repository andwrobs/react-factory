export type SaveQueue =
	| { kind: "idle"; discardedThrough: number }
	| { kind: "requested"; revision: number; discardedThrough: number };

export const initialQueue: SaveQueue = { kind: "idle", discardedThrough: 0 };

export function enqueueSave(queue: SaveQueue) {
	const last =
		queue.kind === "requested" ? queue.revision : queue.discardedThrough;
	return {
		kind: "requested" as const,
		revision: last + 1,
		discardedThrough: queue.discardedThrough,
	};
}

export function discardSaves(queue: SaveQueue): SaveQueue {
	if (queue.kind === "idle") {
		return queue;
	}
	return { kind: "idle", discardedThrough: queue.revision };
}

// Pacer can run between renders or after unmount. Apply each transition
// immediately and publish an immutable snapshot for the view.
export function createSaveQueue(publish: (queue: SaveQueue) => void) {
	let queue = initialQueue;
	return {
		enqueue() {
			queue = enqueueSave(queue);
			publish(queue);
			return queue.revision;
		},
		discard() {
			queue = discardSaves(queue);
			publish(queue);
		},
		shouldSave(revision: number) {
			return revision > queue.discardedThrough;
		},
	};
}
