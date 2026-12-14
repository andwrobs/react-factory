# App state and persistence

Part of the [app reference](../README.md), under [state](README.md).

State that outlives every screen, and the one way anything is kept across reloads.

## Navigation and reload

A route store lives for one subject on screen, an app-lifetime store for the tab.
Persistence keeps selected values across a reload, not the running store or its
pending work.

```mermaid
flowchart TB
    subgraph tab["Current app instance in the tab"]
        subgraph subject["Current subject on screen"]
            routeStore["Route store: selection, details, Archive"]
        end
        appStore["App-lifetime owner: uploads or shared coordination"]
        settings["Persisted store: settings or device memory"]
        persist["persist with partialize"]
        adapter["Viewer storage adapter"]
        settings -->|"selected values only"| persist
        persist -->|"reads and writes through"| adapter
    end
    storage["Browser storage: values keyed by viewer"]
    adapter -->|"saves values"| storage
    storage -->|"restores values after viewer is known"| adapter
```

An issued request can [finish after unmount](commands.md#leaving-the-screen-during-a-request).
After a reload only persisted values return, under the
[viewer's keys](../session.md#what-the-browser-remembers-per-person).

## App-lifetime stores

A store is app-lifetime only when its state must survive leaving the screen:
uploads, coordination across the shell (a drag between panes, a command palette),
settings and device memory. It lives in a `src/lib` capability, built once with
Zustand's `create`.

```ts
// Illustration: src/lib/uploads/upload.store.ts
import { create } from "zustand";
import { devtools } from "zustand/middleware";

export type UploadState = { uploads: readonly Upload[] };
export type UploadActions = {
	actions: {
		add(files: readonly File[], destinationId: string): void;
		cancel(uploadId: string): void;
	};
};

export const initialState: UploadState = { uploads: [] };

export const useUploadStore = create<UploadState & UploadActions>()(
	devtools(
		(set, get) => {
			// Values nothing renders live here: private to the store, as long-lived
			// as it. Never at module scope, never in state.
			const controllers = new Map<string, AbortController>();
			return {
				...initialState,
				actions: {
					add(files, destinationId) { /* … */ },
					cancel(uploadId) {
						controllers.get(uploadId)?.abort();
					},
				},
			};
		},
		{ name: "app:uploads", enabled: import.meta.env.DEV },
	),
);

export const useUploadActions = () => useUploadStore((state) => state.actions);
```

- **Same shape as every store**, with `initialState` exported.
- **Route stores reach it through ports**, never the store itself.
- **Components subscribe with selector hooks.** `getState()` is for actions,
  loaders and ports, never rendering.
- **Tests reset it** before each case, because it is shared.
- **Adding one is a design decision.** Most state that feels global is server data,
  a setting, or one screen's.

## One persistence path

Anything kept across reloads is a Zustand store in `persist` over one storage
adapter. No other module touches `localStorage` or `sessionStorage`.

```ts
// src/lib/preferences/viewer-storage.ts (excerpt)
// The one module that touches `localStorage`. Every key belongs to one
// viewer, so two people sharing a browser never see each other's values.

let viewerId: string | null = null;
const listeners = new Set<() => void>();

const keyFor = (name: string) => `${name}:${viewerId}`;

/**
 * Says whose storage this is. Called once per page load, when the session is
 * known; persisted stores then load that viewer's values.
 */
export function setViewer(id: string) {
	if (id === viewerId) {
		return;
	}
	viewerId = id;
	for (const listener of listeners) {
		listener();
	}
}
// …
/**
 * Storage for `persist`. Before the viewer is known it holds nothing. Storage
 * can also be missing or throw (private windows, blocked site data); a value
 * then lasts only for this visit.
 */
export const viewerStorage: StateStorage = {
	getItem: (name) => {
		if (!viewerId) {
			return null;
		}
		try {
			return localStorage.getItem(keyFor(name));
		} catch {
			return null;
		}
	},
```

Every persisted store:

- **lists what it keeps in `partialize`**, so new state isn't persisted by accident;
- **bumps `version` and brings older values forward in `migrate`** whenever the
  stored shape changes;
- **validates in `merge`**, because stored text can be stale or edited by hand;
- **sets `skipHydration` and rehydrates on `onViewerChange`**, so it loads only the
  [current viewer's](../session.md#what-the-browser-remembers-per-person) values;
- **rehydrates on `onStoredChange`**, so two tabs don't disagree.

## Settings

Settings live in `src/lib/preferences`. The store is private to its folder:

```ts
// src/lib/preferences/settings.store.ts (excerpt)
/** Private to this folder: everything else imports `./settings`. */
export const useSettingsStore = create<SettingsState & SettingsActions>()(
	devtools(
		persist(
			(set) => ({
			// …
			{
				name: storageName,
				storage: createJSONStorage(() => viewerStorage),
				// Loaded below, once the viewer is known.
				skipHydration: true,
				// Only what is named here survives a reload.
				partialize: ({ taskView, detailsOpen }) => ({ taskView, detailsOpen }),
				// Bump when the stored shape changes, and bring old values forward.
				version: 2,
				migrate: (persisted, version) => {
					const legacy = legacySettings.safeParse(persisted);
					if (version < 2 && legacy.success) {
						return settingsSchema.parse({ ...legacy.data, taskView: legacy.data.view });
					}
					return settingsSchema.catch(initialState).parse(persisted);
				},
				merge: (persisted, current) => ({
					...current,
					...settingsSchema.catch(initialState).parse(persisted),
				}),
			},
// …
const load = () => void useSettingsStore.persist.rehydrate();
onViewerChange(load);
// Another tab changed a setting: show it here too.
onStoredChange(storageName, load);
```

Everything else imports the public module, which exports hooks for components and
ports for code that can't subscribe:

```ts
// src/lib/preferences/settings.ts
import { type TaskView, useSettingsStore } from "./settings.store";

export type { TaskView };

// Hooks, for components.
export const useTaskView = () => useSettingsStore((settings) => settings.taskView);
export const useDetailsOpen = () =>
	useSettingsStore((settings) => settings.detailsOpen);
export const useSettingsActions = () =>
	useSettingsStore((settings) => settings.actions);

// Ports, for loaders and route stores, which read at a moment instead of subscribing.
export const taskView = {
	get: () => useSettingsStore.getState().taskView,
};
export const detailsOpen = {
	get: () => useSettingsStore.getState().detailsOpen,
	set: (open: boolean) => useSettingsStore.getState().actions.setDetailsOpen(open),
};
```

```tsx
// A component
const view = useTaskView();
const { setTaskView } = useSettingsActions();

// A loader
const order = orderFor(taskView.get());

// A route store's deps
dockedOpen: detailsOpen,
```

This boundary lets settings move to the server: the hooks become `useQuery` with
an optimistic mutation, the ports read the cache, and no consumer changes.

Never copy a setting into a route store. Read it through a port in an action and
with a hook in a component.

## Device memory

Device memory (expanded tree nodes, recent items, a dismissed hint) persists the
same way but never syncs, so it lives in the `src/lib` capability that uses it.
**Would the viewer be surprised not to find it on another device?** Yes is a
setting; no is device memory. Keep a bounded list of ids, never server data.

## What is never persisted

- Server data. Use Query's own persister for offline reads.
- Route store state. It ends with its subject.
- Anything secret: tokens, signed URLs, credentials.
