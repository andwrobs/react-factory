# Environment and focus

Part of the [app reference](../README.md), under [state](README.md).

Browser state that is neither data nor application state: the environment
(breakpoints, pointer type) and where focus goes next.

## Environment

### Subscription lifetime

The details slice follows breakpoint changes while its provider is mounted:

```mermaid
sequenceDiagram
    participant provider as Provider effect
    participant store as Store and details slice
    participant adapter as Media-query adapter
    provider->>store: start()
    store->>adapter: onDockedChange(listener)
    adapter-->>store: unsubscribe function
    store-->>provider: combined cleanup function
    adapter->>store: Breakpoint changes
    store->>store: Apply changeLayout transition
    provider->>store: Cleanup on unmount
    store->>adapter: Call unsubscribe
```

The creator reads the initial layout without subscribing; the provider's effect
starts and stops subscriptions. An issued request has a
[different lifetime](commands.md#leaving-the-screen-during-a-request).

### Reading and following the environment

One module calls `matchMedia`. Everything else asks it.

```ts
// src/lib/ui/media-query.ts
/**
 * The one module that reads CSS media queries. Where `matchMedia` is missing
 * (some test environments) a query reads as `unsupported` and never changes.
 */
export function matchesMedia(query: string, unsupported = false): boolean {
	return window.matchMedia?.(query).matches ?? unsupported;
}

/** Calls `onChange` when `query` starts or stops matching; returns the unsubscribe. */
export function subscribeToMedia(
	query: string,
	onChange: (matches: boolean) => void,
): () => void {
	const list = window.matchMedia?.(query);
	if (!list) {
		return () => {};
	}
	const listener = () => onChange(list.matches);
	list.addEventListener("change", listener);
	return () => list.removeEventListener("change", listener);
}
```

Components use a hook over `useSyncExternalStore`, which can't show a stale value:

```ts
// src/lib/ui/use-media-query.ts
import { useCallback, useSyncExternalStore } from "react";
import { matchesMedia, subscribeToMedia } from "./media-query";

/** Whether `query` matches now, for components that render by it. */
export function useMediaQuery(query: string): boolean {
	const subscribe = useCallback(
		(onChange: () => void) => subscribeToMedia(query, onChange),
		[query],
	);
	return useSyncExternalStore(subscribe, () => matchesMedia(query));
}
```

A route store gets a port and reads through it, unless a change is a transition
(crossing a breakpoint closes a drawer); then the slice keeps the value and
subscribes in `start()`:

```ts
// The slice's deps
layout: {
	docked(): boolean;
	onDockedChange(listener: (docked: boolean) => void): () => void;
};

// The slice
return {
	actions,
	start: () => layout.onDockedChange((docked) => set(changeLayout(get(), docked), "changeLayout")),
};

// The provider passes
layout: {
	docked: () => matchesMedia(dockedLayout),
	onDockedChange: (listener) => subscribeToMedia(dockedLayout, listener),
},
```

Initial state reads the port once, so the first render is right. Never pass an
environment value into actions. Online status, page visibility and reduced motion
take the same shape: one adapter, a hook for components, a port for stores.

## Focus scope

Most focus needs no state: a native `<dialog>` or a library overlay returns focus
to its trigger, and a target one hook uses is a `useRef`. A focus scope is for
targets that capabilities of one screen share, such as returning focus to whichever
capability opened a panel, with a fallback that is always there.

DOM nodes don't belong in a store. The store keeps a serializable intent
(`focusRequest: "return"`); the scope keeps the elements.

```tsx
// src/lib/focus/focus-scope.tsx (excerpt)
function createScope<Name extends string>(): FocusScope<Name> {
	const elements = new Map<Name, HTMLElement>();
	const refs = new Map<Name, (element: HTMLElement | null) => void>();
		// …
		restore(...names) {
			for (const name of names) {
				const element = elements.get(name);
				if (element?.isConnected) {
					element.focus();
					return true;
				}
			}
			return false;
		},
// …
/** Declares a screen's focus scope. Render `Provider` inside the route store's. */
export function createFocusScope<Name extends string>() {
	const Context = createContext<FocusScope<Name> | null>(null);

	function Provider({ children }: { children: ReactNode }) {
		const [scope] = useState(() => createScope<Name>());
		return <Context value={scope}>{children}</Context>;
	}
```

| Call | Does |
| --- | --- |
| `focus.ref(name)` | A stable callback ref to attach: `ref={focus.ref("detailsToggle")}` |
| `focus.remember(name, element)` | Records an element that isn't attached by `ref`, such as whatever was pressed last |
| `focus.restore(...names)` | Focuses the first named element still on the page; says whether one took focus |
| `focus.forget(name)` | Clears a remembered element |

Declare the scope in the store file and render its provider inside the store's,
so both share a key:

```ts
export const ProjectFocus = createFocusScope<"detailsOpener" | "detailsToggle">();
```

```tsx
<ProjectStoreProvider key={projectId} create={…}>
	<ProjectFocus.Provider>{children}</ProjectFocus.Provider>
</ProjectStoreProvider>
```

The flow has three parts:

1. **The trigger records itself and acts:** `focus.remember("detailsOpener",
   trigger)`, then `details.toggle()`.
2. **The transition records the intent:** `focusRequest: "return"`.
3. **One lifecycle hook claims and carries it out** after the close commits:

```ts
export function useDetailsFocusReturn() {
	const returning = useProjectStore((project) => project.details.focusRequest === "return");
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

`restore` skips targets that left the page, so the toolbar button is the fallback.
