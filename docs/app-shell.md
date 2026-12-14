# App shell

Part of the [app reference](README.md). What wraps every page, where code lives,
how a capability is put together, and the app-wide patterns a screen plugs into.

## Composition roots

In the Data Mode app, four things are built once, each in one place:

| What | Where | Rule |
| --- | --- | --- |
| Query client and router | `src/app.tsx` | Created once and passed down; nothing imports a shared instance |
| Providers | `src/lib/app/app-providers.tsx`, rendered by `src/app.tsx` | A new app-wide provider goes here and nowhere else |
| Services | `src/services.ts` | Exports a getter per service, built on first call. Only this file and tests import a service factory |
| Build-time settings | `src/lib/app/env.ts` | Nothing else reads `import.meta.env`, except `import.meta.env.DEV` |

In Framework Mode, `root.tsx` holds the document and providers, and the framework
builds the router from `routes.ts`. The Query client is the one shared import,
because native route exports can't receive dependencies
([Framework Mode routing](framework-routing.md)).

```tsx
// src/lib/app/app-providers.tsx
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

/** Every app-wide provider, in one place. */
export function AppProviders({
	queryClient,
	children,
}: {
	queryClient: QueryClient;
	children: ReactNode;
}) {
	return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
```

```ts
// src/lib/app/env.ts
import { z } from "zod";

const schema = z.object({
	VITE_APP_NAME: z.string().default("App"),
	VITE_SUPPORT_URL: z.url().optional(),
});

/**
 * Build-time settings, checked once when the app starts. Nothing else reads
 * `import.meta.env`, except for `import.meta.env.DEV`.
 */
export const env = schema.parse(import.meta.env);
```

Parsing settings at startup turns a bad value into one clear error on load.

The root renders the providers, the document, `<RouteFocus />`,
`<ScrollRestoration />` and the outlet. The shell layout renders what stays
through every signed-in page: navigation, the progress indicator, and the single
instances of app-wide UI (the notices, the confirm dialog).

## Where code lives

```text
src/
  app.tsx                 # composition root: Query client, router, providers
  routes.ts               # every route
  services.ts             # a getter for every service
  lib/                    # shared by more than one route, or app-wide
    app/                  # wraps every route: providers, env, errors, focus, progress
    api/                  # the API client and its error type
    query/                # the Query client
    session/              # who is signed in; leaving for sign-in
    preferences/          # settings and the storage adapter
    route-store/          # the kit for route stores
    focus/                # focus scopes
    once/                 # build on first call, for service getters
    ui/                   # design system: components with no app knowledge
    <domain>/             # tasks/, projects/: service, query options, shared hooks
  routes/
    <route>/              # one folder per route, never nested to mirror URLs
      <route>.route.ts    # defineRoute (Data Mode) or native exports (Framework Mode)
      <route>.page.tsx    # page UI
      <route>.store.ts    # only when capabilities share state
      <route>.search.ts   # only when the route has search params
      lib/                # everything else the route owns
        <capability>/     # one capability's files, together
```

- **Organize by owner, then capability.** A capability's view, hook, slice,
  transitions and tests share one folder under the route's `lib/`. There are no
  `components/`, `hooks/`, `utils/` or `types/` folders.
- **Code moves to `src/lib` when a second route needs it** or it takes an
  app-wide job.
- **Imports point one way.** Routes import `lib`; `lib` never imports a route;
  routes never import each other; `lib/ui` imports nothing from the app. Lint
  enforces all four.
- **Suffixes carry meaning**: `.route`, `.page`, `.store`, `.slice`, `.queries`,
  `.service`, `.search`, `.test` ([conventions](conventions.md)).

## A capability: view, hook, connected component

A capability that renders has three parts. The hook reads each value from its
existing owner and keeps no copy.

```mermaid
flowchart TB
    page["Page: composes capabilities"]
    subgraph capability["One capability"]
        connected["Connected component: binds hook to view"]
        hook["Feature hook: joins state and intent"]
        view["View: renders props and raises intent"]
        connected -->|"calls"| hook
        connected -->|"renders with hook results"| view
        view -->|"invokes supplied callbacks"| hook
    end
    owners["Query, URL, settings, route store"]
    page -->|"renders"| connected
    hook -->|"reads through hooks and calls actions"| owners
```

**The view** renders what it is given and reports what the user did. It imports no
store, query or router hook.

```tsx
// src/routes/project/lib/details/details-toggle-view.tsx
import type { MouseEventHandler, Ref } from "react";

/** A view: renders what it is given and says what the user did. No hooks into the app. */
export function DetailsToggleView({
	open,
	onToggle,
	ref,
}: {
	open: boolean;
	onToggle: MouseEventHandler<HTMLButtonElement>;
	ref: Ref<HTMLButtonElement>;
}) {
	return (
		<button
			aria-pressed={open}
			onClick={onToggle}
			ref={ref}
			type="button"
		>
			Details
		</button>
	);
}
```

**The feature hook** joins the owners and returns what the view renders and the
intents it can raise. Sequences, retries and focus live here or below, never in
JSX handlers.

The details hook is [`use-details.ts`](../src/routes/project/lib/details/use-details.ts), shown in [route stores](state/route-stores.md).

**The connected component** binds the two and is what the page renders.

```tsx
// src/routes/project/lib/details/details-toggle.tsx
import { ProjectFocus } from "../../project.store";
import { DetailsToggleView } from "./details-toggle-view";
import { useDetails } from "./use-details";

/** The connected component: the one place the hook meets the view. */
export function DetailsToggle() {
	const details = useDetails();
	const focus = ProjectFocus.useFocusScope();
	return (
		<DetailsToggleView
			onToggle={details.toggle}
			open={details.open}
			ref={focus.ref("detailsToggle")}
		/>
	);
}
```

Keep this proportional: a static component needs no hook, and a small capability
can call its hook in the component. If a JSX handler decides what happens next,
that decision has no owner yet.

Name intents for what the user means (`archive`, `retry`), not the state they set
(`setOpen`). A consumer that calls two setters in order is doing the owner's job.

## Telling the user something

| What happened | Where it shows |
| --- | --- |
| The result of something the user just did on this screen | Beside it: inline in the form, in the dialog, or in the screen's status line. It belongs to the capability's state. |
| Background work finished while they were looking elsewhere | A notice, from the app-lifetime notice store |
| The page couldn't load | The route's error boundary |

```ts
// src/lib/notices/notice.store.ts
import { create } from "zustand";
import { devtools } from "zustand/middleware";

export type Notice = { id: string; text: string };

export type NoticeState = { notices: readonly Notice[] };

export type NoticeActions = {
	actions: {
		/** Says something about work that finished away from where the user is looking. */
		notify(text: string): void;
		dismiss(id: string): void;
	};
};

export const initialState: NoticeState = { notices: [] };

const most = 3;

export const useNoticeStore = create<NoticeState & NoticeActions>()(
	devtools(
		(set) => ({
			...initialState,
			actions: {
				notify: (text) =>
					set(
						({ notices }) => ({
							notices: [...notices, { id: crypto.randomUUID(), text }].slice(-most),
						}),
						false,
						"notify",
					),
				dismiss: (id) =>
					set(
						({ notices }) => ({ notices: notices.filter((notice) => notice.id !== id) }),
						false,
						"dismiss",
					),
			},
		}),
		{ name: "app:notices", enabled: import.meta.env.DEV },
	),
);

export const useNotices = () => useNoticeStore((state) => state.notices);
export const useNoticeActions = () => useNoticeStore((state) => state.actions);
```

The shell renders notices in one live region. Work a screen leaves in flight ends
with the screen and raises no notice ([commands](state/commands.md)).

## Dialogs

- **A dialog is state, not a function call**, owned by its capability. The
  confirm question below is the exception.
- **A dialog that is a place lives in the URL**, so Back closes it.
- **One modal at a time.** The surface underneath gives way in the same action.
- **Focus returns to what opened it.** When the opener is gone, use a
  [focus scope](state/environment-and-focus.md).

## Asking before acting

When work has to stop and ask ("Discard 3 changes?"), the question is state and
the answer is a promise the asking code awaits.

```ts
// src/lib/confirm/confirm.store.ts
import { create } from "zustand";
import { devtools } from "zustand/middleware";

export type Question = { title: string; body: string; confirmLabel: string };

export type ConfirmState = { question: Question | null };

export type ConfirmActions = {
	actions: {
		/** Asks the user and waits. Resolves to their answer; a newer question answers this one "no". */
		ask(question: Question): Promise<boolean>;
		answer(yes: boolean): void;
	};
};

export const initialState: ConfirmState = { question: null };

/**
 * A question that work is waiting on. State holds what to show; the promise's
 * resolver stays private to the store. One dialog in the shell renders
 * `question` and calls `answer`.
 */
export const useConfirmStore = create<ConfirmState & ConfirmActions>()(
	devtools(
		(set) => {
			let resolve: ((yes: boolean) => void) | null = null;
			const settle = (yes: boolean) => {
				resolve?.(yes);
				resolve = null;
			};
			return {
				...initialState,
				actions: {
					ask(question) {
						settle(false);
						set({ question }, false, "ask");
						return new Promise<boolean>((resolver) => {
							resolve = resolver;
						});
					},
					answer(yes) {
						settle(yes);
						set({ question: null }, false, "answer");
					},
				},
			};
		},
		{ name: "app:confirm", enabled: import.meta.env.DEV },
	),
);

export const useQuestion = () => useConfirmStore((state) => state.question);
export const useConfirmActions = () => useConfirmStore((state) => state.actions);
/** A port for route stores: `confirm: askToConfirm`. */
export const askToConfirm = (question: Question) =>
	useConfirmStore.getState().actions.ask(question);
```

One dialog in the shell renders `question` and calls `answer`. A route store asks
through a port, so its tests answer with `() => Promise.resolve(true)`.

## A screen contributing to the shell

The shell can show what the current screen offers (palette commands, header
actions). It can't import the screen, so the screen registers them while mounted.

```ts
// src/lib/command-palette/page-commands.store.ts
import { useEffect } from "react";
import { create } from "zustand";
import { devtools } from "zustand/middleware";

export type PageCommand = { id: string; label: string; run(): void };

export type PageCommandsState = { commands: readonly PageCommand[] };

export type PageCommandsActions = {
	actions: {
		/** Offers these commands while the caller is on screen; returns the function that withdraws them. */
		register(commands: readonly PageCommand[]): () => void;
	};
};

export const initialState: PageCommandsState = { commands: [] };

export const usePageCommandsStore = create<PageCommandsState & PageCommandsActions>()(
	devtools(
		(set) => ({
			...initialState,
			actions: {
				register(commands) {
					set((state) => ({ commands: [...state.commands, ...commands] }), false, "register");
					return () =>
						set(
							(state) => ({
								commands: state.commands.filter((command) => !commands.includes(command)),
							}),
							false,
							"withdraw",
						);
				},
			},
		}),
		{ name: "app:page-commands", enabled: import.meta.env.DEV },
	),
);

/**
 * How a screen contributes to the shell: it registers while mounted and the
 * effect's cleanup withdraws. The shell never imports the screen. Pass a
 * stable array.
 */
export function usePageCommands(commands: readonly PageCommand[]) {
	const register = usePageCommandsStore((state) => state.actions.register);
	useEffect(() => register(commands), [register, commands]);
}
```

This is the only way a route puts something into an app-lifetime store: an effect
that registers and a cleanup that withdraws.

## Small rules

- **One owner per timer.** Pace with `@tanstack/pacer`, never raw `setTimeout`.
  Cancel pending work when its owner goes away, and never let an older result
  overwrite a newer one.
- **Claim one-shot requests.** The hook that carries out a one-time request (move
  focus, scroll to a row) reads and clears it in one action.
- **Format in one module.** Dates, sizes, counts and plurals go through
  `src/lib/format` over `Intl`. Components never build these strings.
- **Report in one module.** Unexpected errors go through one function that redacts
  before it logs. Never log tokens, signed URLs, credentials or request bodies.
- **Let the React Compiler memoize.** Don't write `useMemo`, `useCallback` or
  `memo` by hand.
- **Every control has an accessible name**, every flow works without a pointer,
  every page has one `<h1>`, and motion respects `prefers-reduced-motion`.
