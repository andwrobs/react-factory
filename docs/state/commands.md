# Commands

Part of the [app reference](../README.md), under [state](README.md).

A command is a write the server must carry out. Its request state (sending,
failed, done) belongs to whoever observes it.

| The write | Shape |
| --- | --- |
| One hook starts it and shows its progress (save a form, toggle a star, rename inline) | `useMutation` in the feature hook |
| Several capabilities of one screen observe it, or it changes shared screen state (a dialog, a toolbar, a status line and a selection all follow one Archive) | A command slice in the route store |
| The user must track or control it after leaving the screen (an upload, an export) | An app-lifetime owner in `src/lib` |

Choose by observers, not by size. Most writes are the first row. The glossary
pictures a [command](../glossary.md#command-a-write-the-user-asks-the-server-to-carry-out)
and a [step](../glossary.md#transition-and-step-a-decision-expressed-as-data).

## One confirmation, from click to reply

The command-slice path, with the dialog open and the tasks chosen. `sendArchive`
includes the service call and the cache refresh.

```mermaid
sequenceDiagram
    participant ui as Dialog
    participant slice as Archive slice
    participant rules as Pure transitions
    participant port as sendArchive port
    ui->>slice: confirm()
    slice->>rules: confirmArchive(current state, new key)
    rules-->>slice: step: next state and send intent
    slice->>slice: set(next) with request sending
    slice->>port: sendArchive(intent)
    port-->>slice: settled result after cache refresh
    slice->>rules: finishArchive(current state, sent intent, result)
    rules-->>slice: next state if awaited, plus archived IDs
    opt Archived IDs returned
        slice->>slice: archived(ids) callback removes them from selection
    end
    opt Awaited reply
        slice->>slice: set(next)
    end
```

The slice sends in the same action that applies the new state; no effect watches
`sending`. When the reply settles, the slice reads the **current** state before
applying it. A transition that returns no step changes nothing and sends nothing.
The port's cache work is in [server data](../server-data.md#who-refreshes-the-cache).

## One observer: a mutation

Query owns the request state ([server data](../server-data.md#writing-a-mutation)).
Don't copy `isPending` or the result into a store. If a second capability needs to
know, the write has more than one observer and is a command slice.

## Several observers: a command slice

Each transition takes the slice's state and an intent and returns a **step**: the
next state and, optionally, the request to send.

```ts
// src/routes/project/lib/archive/archive-flow.ts (excerpt)
/** What the port resolves to. It never rejects. */
export type SettledArchive =
	| { status: "done"; archived: readonly string[] }
	| { status: "failed"; reason: string }
	/** No reply: the server may or may not have done it. */
	| { status: "uncertain" };
// …
export type ArchiveState = {
	open: boolean;
	/** What the dialog is for, as the user chose it. */
	taskIds: readonly string[];
	request:
		| { status: "idle" }
		| { status: "sending"; intent: ArchiveIntent }
		| { status: "failed"; intent: ArchiveIntent; reason: string }
		| { status: "uncertain"; intent: ArchiveIntent };
	notice: string | null;
};

export type ArchiveStep = { next: ArchiveState; send?: ArchiveIntent };
// …
export function confirmArchive(
	state: ArchiveState,
	newKey: string,
): ArchiveStep | undefined {
	if (!state.open || state.request.status === "sending") {
		return undefined;
	}
	// A retry repeats the same intent under the same key, so the server can
	// recognize a request it already carried out.
	const intent =
		state.request.status === "idle"
			? { key: newKey, taskIds: state.taskIds }
			: state.request.intent;
	return { next: { ...state, request: { status: "sending", intent } }, send: intent };
}
// …
export function finishArchive(
	state: ArchiveState,
	sent: ArchiveIntent,
	settled: SettledArchive,
): { next?: ArchiveState; archived: readonly string[] } {
	const archived = settled.status === "done" ? settled.archived : [];
	// Only the reply still awaited changes what shows.
	const awaited =
		state.request.status === "sending" && state.request.intent.key === sent.key;
	if (!awaited) {
		return { archived };
	}
```

The slice applies the step, sends through its port, and hands the reply to
`finishArchive`:

```ts
// src/routes/project/lib/archive/archive.slice.ts
import type { Slice, SliceScope } from "~/lib/route-store/route-store";
import {
	type ArchiveIntent,
	type ArchiveState,
	type ArchiveStep,
	closeArchive,
	confirmArchive,
	finishArchive,
	type SettledArchive,
	startArchive,
} from "./archive-flow";

export type { ArchiveState };

export type ArchiveActions = {
	start(taskIds: readonly string[]): void;
	/** Sends the archive, or sends it again after a failed or uncertain reply. */
	confirm(): void;
	close(): void;
};

export type ArchiveDeps = {
	/** Sends one archive and refreshes what it touched. Never rejects. */
	sendArchive(intent: ArchiveIntent): Promise<SettledArchive>;
	newKey(): string;
	/** These tasks left the page. */
	archived(taskIds: readonly string[]): void;
};

export function createArchiveSlice(
	{ get, set }: SliceScope<ArchiveState>,
	{ sendArchive, newKey, archived }: ArchiveDeps,
): Slice<ArchiveActions> {
	function run(step: ArchiveStep | undefined, action: string) {
		if (!step) {
			return;
		}
		set(step.next, action);
		const sent = step.send;
		if (!sent) {
			return;
		}
		void sendArchive(sent).then((settled) => {
			const finished = finishArchive(get(), sent, settled);
			if (finished.archived.length > 0) {
				archived(finished.archived);
			}
			if (finished.next) {
				set(finished.next, "settled");
			}
		});
	}
	return {
		actions: {
			start: (taskIds) => run(startArchive(get(), taskIds), "start"),
			confirm: () => run(confirmArchive(get(), newKey()), "confirm"),
			close: () => set(closeArchive(get()), "close"),
		},
	};
}
```

What makes this hold up:

- **The transitions decide; the slice only applies and sends.** Every rule is a
  pure function you can test with plain values.
- **The request carries an idempotency key** from the `newKey()` port. A retry
  sends the same intent under the same key.
- **Only the awaited reply changes what shows.** A reply to a superseded request
  changes nothing in the dialog.
- **Effects on other capabilities are callbacks.** `archived(ids)` updates the
  selection even when the reply is no longer awaited, because the tasks are gone
  either way.
- **The port never rejects.** It resolves to done, failed or uncertain through the
  [shared classifier](../server-data.md#errors). Uncertain is its own state, never
  shown as a failure.
- **The port refreshes the cache** whatever the outcome. State holds the intent as
  the user gave it, not a list read back from the cache.
- **A command ends with its store.** Leaving the subject forgets the request, which
  still completes and refreshes the cache. If that is unacceptable, the command
  belongs to an app-lifetime owner.

## Leaving the screen during a request

The user leaves project A for project B before Archive settles. The request is
not aborted.

```mermaid
sequenceDiagram
    participant screen as Provider
    participant oldStore as A's store
    participant port as sendArchive
    participant cache as Query cache
    participant newStore as B's store
    oldStore->>port: Send Archive
    screen->>oldStore: Unmount A and unsubscribe
    screen->>newStore: Mount B with fresh state
    port->>cache: Invalidate A's queries
    port-->>oldStore: Return settled result
    oldStore->>oldStore: Apply result to A only
```

The completion updates A's store, which nothing displays any more, and A's store
is collected once the callback finishes. Subscriptions, by contrast, stop on
unmount ([subscription lifetime](environment-and-focus.md#subscription-lifetime)).

## Beyond the screen: an app-lifetime owner

Work that continues while the user navigates (an upload, a long export) belongs
to a `src/lib` capability with an app-lifetime store. Navigation changes who is
watching, never whether the work runs ([app state](app-state-and-persistence.md)).

## Choosing between a mutation and a command slice

| Signal | Mutation | Command slice |
| --- | --- | --- |
| Who shows progress or the result | The hook that started it | A dialog, a status line, a toolbar, another panel |
| Other screen state changes with it | No | Yes: the selection, an open panel, a notice |
| Can start from more than one place | No | Yes: a menu, a drop, a shortcut |
| Needs a retry that repeats the same request | Rarely | Often |

When a mutation's status is passed to siblings, or two components call it and
try to agree, move it to a command slice.
