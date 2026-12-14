# Route stores

Part of the [app reference](../README.md), under [state](README.md).

A route store holds one screen's shared client state for one subject: state two
capabilities read, or that an action in one capability must change in another.
The glossary pictures the [store](../glossary.md#store-state-and-the-actions-that-change-it)
and [slice](../glossary.md#slice-one-capabilitys-part-of-that-store).

## How the slices connect

The project store wires these callbacks when it creates the slices. The arrows
show calls through supplied functions, not imports between slices.

```mermaid
flowchart TB
    provider["Project provider"]
    send["sendArchive: service call and cache refresh"]
    subgraph projectStore["One project store"]
        details["Details slice"]
        archive["Archive slice"]
        selection["Selection slice"]
        details -->|"startArchive(ids) calls archive.start"| archive
        archive -->|"archived(ids) calls selection.remove"| selection
    end
    provider -.->|"supplies"| send
    archive -->|"calls sendArchive(intent)"| send
```

Each slice changes only its own state; the store connects their public actions.
Settings, layout and the key generator are omitted.

## Lifetime: keyed by the subject

The store is created when its provider mounts and dropped when it unmounts. The
provider is keyed by the subject's id, so a new subject remounts everything under
it with a new store.

```tsx
<ProjectStoreProvider key={projectId} create={initializeProjectStore}>
```

That is the whole lifetime model:

- **No reset.** Nothing has to be kept in step with every new piece of state.
- **No subject ids in state.** The store belongs to one project.
- **Replies stay with their subject.** A write that completes after unmount updates
  A's store and query keys while B uses its own.

Component state, scroll position and an open drawer under the provider start again
with each subject. Keep what should survive (the shell, a transfer tray) above the
provider.

## The store file

`<route>.store.ts` declares types, calls each slice's creator, and wires slices to
ports and to each other. It has no state or logic of its own.

```ts
// src/routes/project/project.store.ts (excerpt)
export type ProjectState = {
	selection: SelectionState;
	details: DetailsState;
	archive: ArchiveState;
};
// …
/** External operations bound by the route's store initializer. */
export type ProjectDeps = Pick<DetailsDeps, "dockedOpen" | "layout"> &
	Pick<ArchiveDeps, "sendArchive" | "newKey">;

export function createProjectStore(deps: ProjectDeps): StoreApi<Project> {
	return createStore<Project>()(
		devtools(
			(set, get) => {
				const scope = sliceScopes<ProjectState>(set, get);
				const selection = createSelectionSlice(scope("selection"));
				const archive = createArchiveSlice(scope("archive"), {
					sendArchive: deps.sendArchive,
					newKey: deps.newKey,
					archived: selection.actions.remove,
				});
				const details = createDetailsSlice(scope("details"), {
					dockedOpen: deps.dockedOpen,
					layout: deps.layout,
					startArchive: archive.actions.start,
				});
				return {
					selection: initialSelection,
					details: initialDetails(deps.layout.docked()),
					archive: initialArchive,
					actions: {
						selection: selection.actions,
						details: details.actions,
						archive: archive.actions,
					},
					start: startAll(selection, details, archive),
				};
```

The shape is always the same:

- **State keys are slice names.**
- **`actions`** has the same keys and never changes, so a component that only acts
  never re-renders.
- **`start`** exists when a slice subscribes to something.
- **`devtools`**, in development only, shows every change as `slice/action`.

A component reads with a selector and acts through its capability's actions:

```tsx
function useStartArchive() {
	const selected = useProjectStore((project) => project.selection.ids);
	const { archive } = useProjectActions();
	return () => archive.start([...selected]);
}

// Inside the consuming component
const startArchive = useStartArchive();
return <Button onPress={startArchive}>Archive</Button>;
```

Select the smallest value you render. A selector that returns a new object or
array re-renders on every change; select fields separately or use `useShallow`.

## The provider builds the ports

A route-private initializer binds the project's service, Query cache and browser
ports; the provider mounts the store under its key.

```tsx
// src/routes/project/project.provider.tsx
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { projectStoreInitializer } from "./lib/project-store-initializer";
import { ProjectFocus, ProjectStoreProvider } from "./project.store";

/**
 * The store's composition root. One store and one focus scope per project:
 * another project is another mount of everything inside.
 */
export function ProjectProvider({
	projectId,
	children,
}: {
	projectId: string;
	children: ReactNode;
}) {
	const initializeProjectStore = projectStoreInitializer(useQueryClient(), projectId);
	return (
		<ProjectStoreProvider key={projectId} create={initializeProjectStore}>
			<ProjectFocus.Provider>{children}</ProjectFocus.Provider>
		</ProjectStoreProvider>
	);
}
```

The initializer binds the project and defers store construction:

```ts
// src/routes/project/lib/project-store-initializer.ts
import type { QueryClient } from "@tanstack/react-query";
import { classifyFailure } from "~/lib/api/api-error";
import { detailsOpen } from "~/lib/preferences/settings";
import { taskKeys } from "~/lib/tasks/tasks.queries";
import { matchesMedia, subscribeToMedia } from "~/lib/ui/media-query";
import { getTaskService } from "~/services";
import { createProjectStore, type ProjectDeps } from "../project.store";

const dockedLayout = "(min-width: 1100px)";

/** Every port the store needs, built from the real services, cache, settings and browser. */
function projectDeps(queryClient: QueryClient, projectId: string): ProjectDeps {
	return {
		newKey: () => crypto.randomUUID(),
		async sendArchive(intent) {
			try {
				const { archived } = await getTaskService().archive(intent);
				return { status: "done", archived };
			} catch (error) {
				return classifyFailure(error);
			} finally {
				await queryClient.invalidateQueries({ queryKey: taskKeys.project(projectId) });
			}
		},
		dockedOpen: detailsOpen,
		layout: {
			docked: () => matchesMedia(dockedLayout),
			onDockedChange: (listener) => subscribeToMedia(dockedLayout, listener),
		},
	};
}

/** Binds one project's ports while deferring store construction until mount. */
export function projectStoreInitializer(queryClient: QueryClient, projectId: string): () => ReturnType<typeof createProjectStore> {
	return () => createProjectStore(projectDeps(queryClient, projectId));
}
```

React may run `create` twice in development, so a store creator has no side
effects. Subscriptions, requests and timers start in `start()`.

## Slices

A slice is one capability's part of the store, in
`lib/<capability>/<capability>.slice.ts`.

- **One key.** It exports a state type, its initial value, an actions type and a
  deps type, and reads and writes only its own key through its scope.
- **Pure transitions beside it** decide the next state; the slice applies them.
  Most tests go there.
- **Nothing that reaches out.** It never imports another slice, a store, a service,
  the Query client or a browser adapter. What it needs arrives in `deps`.
- **Other capabilities are callbacks** the store wires to another slice's action.
  An intent that spans capabilities belongs to the slice where the user starts it.

The transitions:

```ts
// src/routes/project/lib/details/details-state.ts
// Pure transitions for the details panel: a docked column on a wide screen,
// a drawer on a narrow one. Whether the docked column is open is a setting,
// so it isn't here.

export type DetailsState = {
	/** The screen is wide enough for the docked column. */
	docked: boolean;
	/** The drawer is open; meaningful only when not docked. */
	drawerOpen: boolean;
	/** Focus the panel owes: its heading after opening, the opener after closing. */
	focusRequest: "heading" | "return" | null;
};

export const initialDetails = (docked: boolean): DetailsState => ({
	docked,
	drawerOpen: false,
	focusRequest: null,
});

export const openDetails = (state: DetailsState): DetailsState => ({
	...state,
	drawerOpen: !state.docked,
	focusRequest: "heading",
});

export const closeDetails = (state: DetailsState): DetailsState => ({
	...state,
	drawerOpen: false,
	focusRequest: "return",
});

/** Crossing the breakpoint ends a drawer for good. */
export const changeLayout = (state: DetailsState, docked: boolean): DetailsState =>
	state.docked === docked ? state : { docked, drawerOpen: false, focusRequest: null };

export const focusClaimed = (state: DetailsState): DetailsState =>
	state.focusRequest ? { ...state, focusRequest: null } : state;
```

The slice that applies them:

```ts
// src/routes/project/lib/details/details.slice.ts (excerpt)
export type DetailsDeps = {
	/** The viewer's setting: is the docked column open? */
	dockedOpen: { get(): boolean; set(open: boolean): void };
	/** The docked breakpoint. */
	layout: {
		docked(): boolean;
		onDockedChange(listener: (docked: boolean) => void): () => void;
	};
	/** Opens the archive dialog for these tasks. */
	startArchive(taskIds: readonly string[]): void;
};
		// …
		toggle() {
			const { docked, drawerOpen } = get();
			if (docked ? dockedOpen.get() : drawerOpen) {
				actions.close();
			} else {
				actions.open();
			}
		},
		archive(taskIds) {
			if (!get().docked) {
				set(closeDetails(get()), "close");
			}
			startArchive(taskIds);
		},
	// …
	return {
		actions,
		// A change of layout is a transition here, so the store follows it.
		start: () =>
			layout.onDockedChange((docked) =>
				set(changeLayout(get(), docked), "changeLayout"),
			),
	};
```

- `toggle` reads the setting when it runs; the store holds no copy.
- `archive` starts in the panel, so it belongs here and reaches Archive through a
  callback.
- `start` follows the breakpoint, because crossing it ends the drawer.

A simple slice needs no transition module:

```ts
// src/routes/project/lib/selection/selection.slice.ts
import type { Slice, SliceScope } from "~/lib/route-store/route-store";

export type SelectionState = { ids: ReadonlySet<string> };

export type SelectionActions = {
	replace(ids: Iterable<string>): void;
	clear(): void;
	/** Drops tasks that left the page. */
	remove(ids: readonly string[]): void;
};

export const initialSelection: SelectionState = { ids: new Set() };

export function createSelectionSlice({
	get,
	set,
}: SliceScope<SelectionState>): Slice<SelectionActions> {
	return {
		actions: {
			replace: (ids) => set({ ids: new Set(ids) }, "replace"),
			clear: () => set(initialSelection, "clear"),
			remove(ids) {
				const kept = [...get().ids].filter((id) => !ids.includes(id));
				if (kept.length < get().ids.size) {
					set({ ids: new Set(kept) }, "remove");
				}
			},
		},
	};
}
```

### What may enter a slice

State enters the route store only if **two capabilities read it, or an action in
another capability must change it.** A dialog only its trigger opens keeps its
state in its component; a filter only the list reads stays in the list's hook or
the URL.

## Ports

A port gives a store one thing from outside. The slice declares its type, named
for the need, not the provider.

| The store needs | Port | The provider passes |
| --- | --- | --- |
| To send a request and refresh what it touched | `sendArchive(intent): Promise<SettledArchive>` | A closure over the service and the Query client |
| A current outside value, at the moment of an action | `dockedOpen.get()` | A port the value's owner exports |
| To change an outside value | `dockedOpen.set(open)` | The same port |
| To react when an outside value changes | `layout.onDockedChange(listener)` | A closure over the adapter |
| Randomness or time | `newKey()`, `now()` | `crypto.randomUUID`, `Date.now` |

- **Functions, not objects.** When a setting moves to the server, its port is
  reimplemented in one place and no slice changes.
- **A port that sends never rejects**; it resolves to done, failed or uncertain.
- **Read through unless the store must react.** An action calls the port for the
  current value. A store mirrors an outside value only when a change in it is a
  transition, and then subscribes in `start()`.

A feature hook subscribes to the store for screen state and to the setting's owner
for the setting:

```ts
// src/routes/project/lib/details/use-details.ts
import { type MouseEvent, useEffect } from "react";
import { useDetailsOpen } from "~/lib/preferences/settings";
import { ProjectFocus, useProjectActions, useProjectStore } from "../../project.store";

/** What the details panel shows and how to open or close it. */
export function useDetails() {
	const { docked, drawerOpen } = useProjectStore((project) => project.details);
	// Read through: the setting's owner renders it; the store holds no copy.
	const dockedOpen = useDetailsOpen();
	const { details } = useProjectActions();
	const focus = ProjectFocus.useFocusScope();
	return {
		docked,
		open: docked ? dockedOpen : drawerOpen,
		/** Whatever was pressed is where focus comes back to. */
		toggle(event: MouseEvent<HTMLButtonElement>) {
			focus.remember("detailsOpener", event.currentTarget);
			details.toggle();
		},
		close: details.close,
	};
}

/** Run once on the page: after a close commits, focus returns to what opened the panel. */
export function useDetailsFocusReturn() {
	const returning = useProjectStore(
		(project) => project.details.focusRequest === "return",
	);
	const { details } = useProjectActions();
	const focus = ProjectFocus.useFocusScope();
	useEffect(() => {
		if (!returning || details.claimFocus() !== "return") {
			return;
		}
		focus.restore("detailsOpener", "detailsToggle");
		focus.forget("detailsOpener");
	}, [details, focus, returning]);
}
```

## The kit

One module builds every route store; no store file touches React context.

| Export | Does |
| --- | --- |
| `createRouteStoreContext<T>(name)` | Returns `Provider`, `useStore(selector)` and `useActions()`. `Provider` takes `create`, calls it once when it mounts, runs the store's `start()` in one effect and its stop function on unmount. |
| `sliceScopes<State>(set, get)` | Returns `scope(key)`, which gives a slice `get()` and `set(next, action)` for its own key. `set` names the change `key/action` in devtools and does nothing when `next` is the current value. |
| `startAll(...slices)` | Combines the slices' `start` functions into the store's. |
| `SliceScope<S>`, `Slice<Actions>` | What a slice creator takes and returns. |

`sliceScopes` is called once with the state type so that each `scope("key")` infers
its slice's type from the key alone.

```tsx
// src/lib/route-store/route-store.tsx (excerpt)
export function createRouteStoreContext<T extends RouteStoreShape>(name: string) {
	const Context = createContext<StoreApi<T> | null>(null);

	function Provider({
		create,
		children,
	}: {
		create: () => StoreApi<T>;
		children: ReactNode;
	}) {
		const [store] = useState(create);
		useEffect(() => store.getState().start?.(), [store]);
		return <Context value={store}>{children}</Context>;
	}
// …
/** Binds the store's state type once, so `scope("key")` infers each slice's type. */
export function sliceScopes<State extends object>(
	set: NamedSet<State>,
	get: () => State,
) {
	return function scope<K extends keyof State & string>(
		key: K,
	): SliceScope<State[K]> {
		return {
			get: () => get()[key],
			set(next, action) {
				if (Object.is(get()[key], next)) {
					return;
				}
				// The scope ties next to this key, which the computed property type loses.
				set({ [key]: next } as unknown as Partial<State>, false, `${key}/${action}`);
			},
		};
	};
}
```

## Tests

Test transitions as plain functions, and each store built fresh with plain
functions for ports ([testing](../testing.md#stores)).
