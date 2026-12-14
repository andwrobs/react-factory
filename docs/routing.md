# Routing (Data Mode)

Part of the [app reference](README.md). Conventions for the Data Mode `src/`:
route objects passed to `createBrowserRouter`, with no file conventions or code
generation. [Framework Mode routing](framework-routing.md) covers the Vite plugin.

## The router's job

The router owns which page a URL shows, when navigation happens, what the URL
holds, and which boundary catches a failure. Query owns server data; loaders only
make it ready before a page renders ([server data](server-data.md)).

## A route is a few files, each with one role

Every route has a folder. Files at its root are named `<route>.<role>.ts`, so the
role is in the name and a search for `.route.ts` or `.queries.ts` finds every one.

| File | Holds | Exports |
| --- | --- | --- |
| `project.route.ts` | Everything the router runs before the page renders: the path, what to load, a guard, which page to import | `projectRoute` |
| `project.page.tsx` | The screen: reads the cache and the URL, composes capabilities | `ProjectPage` |
| `project.queries.ts` | Query options for the data this route reads | `projectTasksOptions` |
| `project.search.ts` | The route's search params: schema, parser, hook | `parseProjectSearch`, `useProjectSearch` |
| `project.store.ts` | The screen's shared client state, when capabilities share any ([route stores](state/route-stores.md)) | `createProjectStore` |
| `project.provider.tsx` | Binds the initializer and provides the store, keyed by the subject | `ProjectProvider` |
| `app-shell.layout.tsx` | For a layout route: what surrounds its children, with an `<Outlet />` | `AppShellLayout` |

A route has only the files it needs. A static page is a `.route.ts` and a
`.page.tsx`. Everything else the route owns sits under the route's `lib/`
([app shell](app-shell.md#where-code-lives)).

The route and page are split because the router needs `.route.ts` up front and
`.page.tsx` only when the route matches. Every page stays out of the first
download, and the loader starts while the page's code is still arriving.

## The route file

```ts
// src/routes/project/project.route.ts
import { defineRoute } from "~/lib/router/define-route";
import { projectTasksOptions } from "./project.queries";
import { parseProjectSearch } from "./project.search";

export const projectRoute = defineRoute({
	path: "projects/:projectId",
	page: async () => (await import("./project.page")).ProjectPage,
	async load({ params, search }, { queryClient }) {
		const { order } = parseProjectSearch(search);
		await queryClient.ensureQueryData(projectTasksOptions(params.projectId, order));
	},
});
```

Every Data Mode route is built by one helper:

```tsx
// src/lib/router/define-route.tsx (excerpt)
/** What every route may need from the app. `app.tsx` builds it once. */
export type RouteDeps = { queryClient: QueryClient };

/** Data Mode route factory. `routes.ts` supplies deps and children; Framework Mode needs no helper: `routes.ts` calls `route()` directly. */
export type RouteFactory = (deps: RouteDeps, children?: RouteObject[]) => RouteObject;

/** The path's params, all present: `"projects/:projectId"` gives `{ projectId: string }`. */
export type RouteParams<Path extends string> = { [Name in PathParam<Path>]: string };

/** The props a page receives. */
export type PageProps<Path extends string> = { params: RouteParams<Path> };

type RouteConfig<Path extends string> = {
	/** The URL segment. Leave out for a layout that adds none. */
	path?: Path;
	/** The parent's default child. An index route has no path and no children. */
	index?: true;
	/** Loads the page (or layout) when the route first matches, so its code stays out of the first download. */
	page(): Promise<ComponentType<PageProps<Path>>>;
	/**
	 * Warms the Query cache with what the page can't render without. It returns
	 * nothing: the page reads the cache with the same query options.
	 */
	load?(
		args: { params: RouteParams<Path>; search: URLSearchParams; request: Request },
		deps: RouteDeps,
	): Promise<void>;
	/** Runs before every loader at or under this route. */
	guard?(deps: RouteDeps): MiddlewareFunction;
	/** Shown while the first page loads. Set it on the root route. */
	fallback?: ComponentType;
};
```

What the helper settles, so no route has to:

- **`load` returns `Promise<void>`**, so a loader can't hand data to the page.
- **The page is a dynamic import**, so each page is its own chunk.
- **Params are typed from the path.** A page whose props don't match its route's
  path fails to compile.
- **Dependencies are passed in.** Nothing imports a shared Query client, so a test
  hands each route its own.
- **Every route has an error boundary.** A failure replaces that page and nothing
  around it.

## The route tree

One file assembles every route. Folders never nest to mirror URLs; nesting is
decided here.

```ts
// src/routes.ts
import type { RouteObject } from "react-router";
import type { RouteDeps } from "~/lib/router/define-route";
import { appShellRoute } from "./routes/app-shell/app-shell.route";
import { notFoundRoute } from "./routes/not-found/not-found.route";
import { projectRoute } from "./routes/project/project.route";
import { rootRoute } from "./routes/root/root.route";
import { signInRoute } from "./routes/sign-in/sign-in.route";

/**
 * The whole route tree, in one place. Folders never nest to mirror URLs:
 * nesting is decided here.
 */
export function createRoutes(deps: RouteDeps): RouteObject[] {
	return [
		rootRoute(deps, [
			signInRoute(deps),
			appShellRoute(deps, [projectRoute(deps)]),
			notFoundRoute(deps),
		]),
	];
}
```

```tsx
// src/app.tsx
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { AppProviders } from "~/lib/app/app-providers";
import { createQueryClient } from "~/lib/query/query-client";
import { createRoutes } from "./routes";

// The app's composition root: one Query client, shared by the routes (for
// loaders and guards) and the provider (for components).
const queryClient = createQueryClient();
const router = createBrowserRouter(createRoutes({ queryClient }));

export function App() {
	return (
		<AppProviders queryClient={queryClient}>
			<RouterProvider router={router} />
		</AppProviders>
	);
}
```

## Loading data

The loader and the page use the same query options, so they share one cache
entry: the loader awaits it and the page reads it. This is the default
`ensureQueryData` path, after the session guard allows navigation.

```mermaid
sequenceDiagram
    participant loader as Route load
    participant cache as Query client
    participant service as Task service
    participant page as Project page
    loader->>cache: ensureQueryData(projectTasksOptions)
    alt No cached data
        cache->>service: Fetch tasks
        service-->>cache: Tasks
    else Cached data exists
        cache->>cache: Use cached tasks, fresh or stale
    end
    cache-->>loader: Data available
    loader-->>page: Navigation can render the page
    page->>cache: Read with the same query options
    cache-->>page: Cached tasks
    opt Cached tasks are stale
        cache->>service: Background refetch on mount
        service-->>cache: Current tasks
        cache-->>page: Updated tasks
    end
```

The arrow from loader to page means navigation is ready; no data passes between
them. The options live in [`project.queries.ts`](../src/routes/project/project.queries.ts),
shown in [server data](server-data.md#keys-and-options).

| Call | Does | Use for |
| --- | --- | --- |
| `ensureQueryData(options)` | Returns cached data at once, fresh or stale; fetches only when there is none | The default. Navigation shows what is cached, and the page refetches stale data behind it. |
| `fetchQuery(options)` | Returns fresh cached data; waits for a refetch when it is stale | A page that would mislead with stale data: a form seeded from the record. |
| `prefetchQuery(options)` | Starts a fetch and never throws | Secondary data. Don't `await` it. |

**Await what the page can't render without; start the rest** with
`void queryClient.prefetchQuery(…)` under its own `<Suspense>`, so a slow side
panel or count never holds up navigation.

`load` does three things at most: read params and search params, decide what this
navigation needs, and await it. It doesn't transform data, catch errors or check
the session.

## The page

```tsx
// src/routes/project/project.page.tsx
import { useSuspenseQuery } from "@tanstack/react-query";
import { DetailsToggle } from "./lib/details/details-toggle";
import { useDetailsFocusReturn } from "./lib/details/use-details";
import { ProjectProvider } from "./project.provider";
import { projectTasksOptions } from "./project.queries";
import { useProjectSearch } from "./project.search";

function ProjectContent({ projectId }: { projectId: string }) {
	useDetailsFocusReturn();
	const { order } = useProjectSearch();
	// The loader put it in the cache, so `tasks` is never undefined.
	const { data: tasks } = useSuspenseQuery(projectTasksOptions(projectId, order));
	return (
		<>
			<title>{`Project ${projectId}`}</title>
			<h1>Tasks</h1>
			<DetailsToggle />
			<ul>
				{tasks.map((task) => (
					<li key={task.id}>{task.name}</li>
				))}
			</ul>
		</>
	);
}

export function ProjectPage({ params: { projectId } }: { params: { projectId: string } }) {
	return (
		<ProjectProvider projectId={projectId}>
			<ProjectContent projectId={projectId} />
		</ProjectProvider>
	);
}
```

- **`useSuspenseQuery`, with the loader's options**, so the page has no loading
  branch. If a loader forgets something, the page suspends instead of crashing.
- **Errors reach the boundary only when there is nothing to show.** A failed
  background refetch leaves the page as it is.
- **The title is a `<title>` element**, hoisted into the head by React.
- **The page composes.** It renders the screen's provider and its capabilities'
  connected components, passes ids rather than data, and holds no workflow.

## What lives in the URL

State belongs in the URL when Back, reload or a pasted link should restore it:
the record in the path; sort, filter, page, tab and an open preview in search
params. One file per route names, parses and writes them.

```ts
// src/routes/project/project.search.ts
import { useSearchParams } from "react-router";
import { z } from "zod";

// What this page keeps in the URL's search params: the one place they are
// named, parsed and written.

const defaults = { order: "name" } as const;

const schema = z.object({
	/** A filter: changing it replaces the history entry. */
	order: z.enum(["name", "due"]).catch(defaults.order),
	/** A place: the task open in the preview. Opening it adds a history entry. */
	task: z.string().min(1).optional().catch(undefined),
});

export type ProjectSearch = z.infer<typeof schema>;

/** Never throws: a value the page doesn't know becomes its default. */
export function parseProjectSearch(params: URLSearchParams): ProjectSearch {
	return schema.parse(Object.fromEntries(params));
}

/** The next params: a default or missing value leaves the URL, so links stay short. */
function write(params: URLSearchParams, changes: Partial<ProjectSearch>) {
	const next = new URLSearchParams(params);
	for (const [name, value] of Object.entries(changes)) {
		const isDefault = value === defaults[name as keyof typeof defaults];
		if (value === undefined || isDefault) {
			next.delete(name);
		} else {
			next.set(name, value);
		}
	}
	return next;
}

export function useProjectSearch() {
	const [params, setParams] = useSearchParams();
	return {
		...parseProjectSearch(params),
		setOrder: (order: ProjectSearch["order"]) =>
			setParams(write(params, { order }), { replace: true }),
		openTask: (task: string) => setParams(write(params, { task })),
		closeTask: () => setParams(write(params, { task: undefined })),
	};
}
```

- **Parsing never throws.** A URL is user input, and old links outlive the code
  that wrote them.
- **Defaults leave the URL**, so changing a default later doesn't strand old links.
- **Filters replace, places push.** Back doesn't step through every sort change,
  and does close a preview.
- **The loader and the page both parse with `parseProjectSearch`.**
- **A setting can supply the default when the URL is silent.** Pass its current
  value to the parser from both the loader and the hook; the resolved value goes
  in the query key.
- **A text input backed by the URL keeps its own draft.** The URL is written after
  a debounce, and the draft follows the URL when it changes from elsewhere (Back).

## The session guard

One guard on the shell route covers every signed-in page. It is middleware, so it
runs before every loader beneath it; a parent loader can't promise that, because
loaders run in parallel.

```ts
// src/routes/app-shell/app-shell.route.ts
import { redirectDocument } from "react-router";
import { isUnauthorized } from "~/lib/api/api-error";
import { defineRoute } from "~/lib/router/define-route";
import { requireSession } from "~/lib/session/session";

/**
 * The layout around every signed-in page, and the one guard for all of them.
 * The guard runs before any loader beneath it, so no loader checks the session.
 */
export const appShellRoute = defineRoute({
	page: async () => (await import("./app-shell.layout")).AppShellLayout,
	guard: ({ queryClient }) =>
		async function signedIn({ request }) {
			try {
				await requireSession(queryClient);
			} catch (error) {
				if (!isUnauthorized(error)) {
					throw error;
				}
				const { pathname, search } = new URL(request.url);
				throw redirectDocument(
					`/sign-in?returnTo=${encodeURIComponent(pathname + search)}`,
				);
			}
		},
});
```

```tsx
// src/routes/app-shell/app-shell.layout.tsx
import { Outlet } from "react-router";
import { NavigationProgress } from "~/lib/app/navigation-progress";

/** What stays on screen through every signed-in page. */
export function AppShellLayout() {
	return (
		<>
			<NavigationProgress />
			<nav aria-label="Main">{/* Navigation. */}</nav>
			<main>
				<Outlet />
			</main>
		</>
	);
}
```

A session that ends between navigations is handled once, by the Query client
([session](session.md)).

## Failures

`defineRoute` gives every route the same error boundary, and where a route sits in
the tree decides what stays on screen:

| The failure is in | Rendered by | Stays on screen |
| --- | --- | --- |
| A page or its loader | That route's boundary, inside its parent's `<Outlet />` | The shell and its navigation |
| The shell or its guard | The shell's boundary, inside the root | Nothing but the message |
| The root | The root's boundary | Nothing but the message |

```tsx
// src/lib/app/route-error.tsx (excerpt)
export type ErrorKind = "not-found" | "forbidden" | "offline" | "unexpected";

/** What went wrong, in the user's terms. */
export function errorKind(error: unknown): ErrorKind {
	const status = isRouteErrorResponse(error) ? error.status : undefined;
	if (status === 404 || isNotFound(error)) {
		return "not-found";
	}
	if (status === 403 || isForbidden(error)) {
		return "forbidden";
	}
	if (isOffline(error)) {
		return "offline";
	}
	return "unexpected";
}
// …
/** What every route's error boundary renders. */
export function RouteError({ error }: { error: unknown }) {
	const kind = errorKind(error);
	// An unexpected error is a bug: report it. `ApiError`s are already reported once.
	if (kind === "unexpected" && !(error instanceof ApiError)) {
		console.error(error);
	}
	return <RouteErrorMessage kind={kind} />;
}
```

A loader doesn't translate errors. A service call that fails throws an `ApiError`
through `ensureQueryData` to the boundary, and `errorKind` decides what to say. To
refuse a URL the server was never asked about, throw a response from `load`:
`throw data(null, { status: 404 })`.

## While a page loads

Navigation keeps the current page on screen until the next one's `load` finishes,
so there is no skeleton to design for navigation. One indicator in the shell says
the app is working:

```tsx
// src/lib/app/navigation-progress.tsx
import { useNavigation } from "react-router";

/**
 * The one sign that a page is loading. The page on screen stays until the
 * next one is ready, so there is nothing else to show. CSS delays it, so a
 * fast navigation shows nothing.
 */
export function NavigationProgress() {
	const { state } = useNavigation();
	if (state === "idle") {
		return null;
	}
	return <div aria-label="Loading page" className="navigation-progress" role="progressbar" />;
}
```

```css
.navigation-progress {
	/* Invisible for the first 150ms, so a fast navigation shows nothing. */
	animation: navigation-progress-appear 0s 150ms both;
}
@keyframes navigation-progress-appear {
	from { opacity: 0; }
	to { opacity: 1; }
}
```

- The root route's `fallback` is for the first load only, before any page exists.
  It is imported eagerly, so keep it free of dependencies.

  ```ts
  // src/routes/root/root.route.ts
  import { defineRoute } from "~/lib/router/define-route";
  import { RootFallback } from "./root.fallback";

  /** Wraps every page: focus and scroll on navigation, and the first-load fallback. */
  export const rootRoute = defineRoute({
  	page: async () => (await import("./root.layout")).RootLayout,
  	fallback: RootFallback,
  });
  ```

- `<Suspense>` fallbacks are for secondary data the loader started without
  awaiting.
- Don't add `shouldRevalidate` to save work. Loaders are cheap because they read
  the cache.

## Links

A link can warm the next page's data when the user shows intent, with the same
query options the route's `load` uses:

```tsx
function usePrefetchProject(projectId: string) {
	const queryClient = useQueryClient();
	return () => void queryClient.prefetchQuery(projectTasksOptions(projectId, "name"));
}

// Inside the component
const prefetch = usePrefetchProject(project.id);
return <Link onFocus={prefetch} onMouseEnter={prefetch} to={`/projects/${project.id}`}>{project.name}</Link>;
```

Do this for the few links where the wait is worth removing, not for every link.

## Focus and scroll after navigation

When the path changes, focus moves to the page's heading:

```tsx
// src/lib/app/route-focus.tsx
import { useEffect, useRef } from "react";
import { useLocation } from "react-router";

/**
 * A single-page app doesn't announce navigation. When the path changes, focus
 * moves to the new page's heading, so screen readers read it and the keyboard
 * continues from the top. Search-param changes and the first load leave focus
 * alone. Render it once, in the root.
 */
export function RouteFocus() {
	const { pathname } = useLocation();
	const previous = useRef(pathname);
	useEffect(() => {
		if (previous.current === pathname) {
			return;
		}
		previous.current = pathname;
		const target =
			document.querySelector<HTMLElement>("main h1") ??
			document.querySelector<HTMLElement>("main");
		if (!target) {
			return;
		}
		target.tabIndex = -1;
		target.focus({ preventScroll: true });
	}, [pathname]);
	return null;
}
```

The root layout renders it once, with the router's scroll restoration. Every page
has one `<h1>` inside `<main>`.

```tsx
// src/routes/root/root.layout.tsx
import { Outlet, ScrollRestoration } from "react-router";
import { RouteFocus } from "~/lib/app/route-focus";

export function RootLayout() {
	return (
		<>
			<RouteFocus />
			<ScrollRestoration />
			<Outlet />
		</>
	);
}
```

## Unsaved changes

A form's feature hook passes whether the draft differs from what was saved, and
its view renders the question.

```ts
// src/lib/app/use-unsaved-changes.ts
import { useCallback } from "react";
import { useBeforeUnload, useBlocker } from "react-router";

/**
 * Holds the user on the page while `dirty`. A navigation inside the app waits
 * for `leave` or `stay`; closing or reloading the tab gets the browser's own
 * prompt.
 */
export function useUnsavedChanges(dirty: boolean) {
	const blocker = useBlocker(dirty);
	useBeforeUnload(
		useCallback(
			(event) => {
				if (dirty) {
					event.preventDefault();
				}
			},
			[dirty],
		),
	);
	return {
		/** A navigation is waiting: ask the user. */
		asking: blocker.state === "blocked",
		leave: () => blocker.proceed?.(),
		stay: () => blocker.reset?.(),
	};
}
```

## What the router is not used for

These follow from Query owning server data, not from React Router.

| Don't use | Because |
| --- | --- |
| Route `action`s, `useFetcher`, `useSubmit` for writes | Router revalidation knows nothing about the Query cache, so a second write path needs a second way to refresh data. Writes are mutations or command slices ([commands](state/commands.md)). |
| `useLoaderData` | A loader's return value is a second copy of server data that invalidation can't refresh. `load` returns nothing. |
| `useParams` in a page | The page receives typed `params` as a prop. Components further down receive ids from the page. |
| The URL hash for state | It isn't sent to loaders and doesn't parse with the rest. |
| Folder nesting to express URL nesting | The tree is in `routes.ts`, where it can be read in one place. |

## If the app uses framework mode

Use [Framework Mode routing](framework-routing.md); `defineRoute` is Data Mode
only. Query options, services, URL parsing, feature ownership and route stores
carry over unchanged.
