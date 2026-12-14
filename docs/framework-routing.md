# Routing (Framework Mode)

The Framework SPA variant under [`framework/src/`](../framework/src/routes.ts)
keeps the Data Mode example's Query data and client state, and uses React Router's
Vite plugin for route modules, generated types and code splitting
(`appDirectory: "src"`, `ssr: false`).

## Choose the routing pattern by mode

| Concern | Data Mode (`src/`) | Framework Mode (`framework/src/`) |
| --- | --- | --- |
| Route registration | `defineRoute` returns a factory for runtime `RouteObject`s | `routes.ts` calls `route()` and `layout()` directly |
| Route tree | `createRoutes(deps)` feeds `createBrowserRouter` | `routes.ts` default-exports a `RouteConfig` |
| Runtime behavior | `path`, `page`, `load`, `guard` in `defineRoute` | Native exports in the registered `.route.ts` |
| Page types | Helper infers params from the path and checks page props | `Route.ComponentProps` generated for the registered module |
| Required Query data | `load` warms an injected Query client | `clientLoader` warms a module-level browser Query client |
| Session prerequisite | `guard` becomes runtime middleware | Native `clientMiddleware` on the shell route |
| Chunks | The page is its own chunk; `load` ships up front | One chunk per route; `splitRouteModules` (on by default) loads `clientLoader` apart from the component when they share no module-level code |
| App entry | `app.tsx` creates the router and providers | `root.tsx` supplies document, providers, fallback and boundary |

## What changes, and why it matters

Three rules differ from Data Mode. Everything else carries over.

- **The Query client is a module-level instance.** Native exports can't receive
  `RouteDeps`, so `clientLoader` and `root.tsx` import one client from
  `lib/query-client.client.ts`. Tests share it and clear it in `afterEach`.
- **The guard is the shell's `clientMiddleware` export.** Like the Data Mode guard,
  it runs before every loader beneath the shell; a parent `clientLoader` can't,
  because matched loaders run in parallel.
- **The route/page split keeps `clientLoader` loadable on its own.** With
  `splitRouteModules`, the loader starts while the page downloads, provided the two
  share no module-level code.

## One place for the tree

```ts
// framework/src/routes.ts
import { layout, type RouteConfig, route } from "@react-router/dev/routes";

// The whole tree, in one place. File paths are relative to appDirectory
// (framework/src). src/root.tsx wraps this tree; it is not an entry here.
export default [
	route("sign-in", "routes/sign-in/sign-in.route.ts"),
	layout("routes/app-shell/app-shell.route.ts", [
		route("projects/:projectId", "routes/project/project.route.ts"),
	]),
	route("*", "routes/not-found/not-found.route.ts"),
] satisfies RouteConfig;
```

`routes.ts` is the only file that calls `route()`, `layout()` or `index()`, or
imports `@react-router/dev/routes`.

- **File paths are relative to `appDirectory`**, not to `routes.ts`.
- **No per-route factory files.** When the tree outgrows one screen, split
  `routes.ts` by area (`routes/admin.routes.ts`), not by route.
- **The framework wraps the tree in `src/root.tsx`.**

## The registered route module

```ts
// framework/src/routes/project/project.route.ts
import { projectTasksOptions } from "~/routes/project/project.queries";
import { parseProjectSearch } from "~/routes/project/project.search";
import { queryClient } from "../../lib/query-client.client";
import type { Route } from "./+types/project.route";
import { ProjectPage } from "./project.page";

// Import, then `export default`: the compiler adds route props only to a default
// export declaration. `export { ProjectPage as default } from …` gets none.
export default ProjectPage;

export async function clientLoader({ params, request }: Route.ClientLoaderArgs) {
	const { order } = parseProjectSearch(new URL(request.url).searchParams);
	await queryClient.ensureQueryData(projectTasksOptions(params.projectId, order));
	return null;
}
```

`clientLoader` parses the URL, awaits the shared Query options and returns `null`,
so Query stays the owner. An app can instead return `loaderData` and let React
Router own the data. The explicit `export default` matters: the re-export shorthand
renders the page with no props.

## How the separate Page gets its types

```tsx
// framework/src/routes/project/project.page.tsx
import type { Route } from "./+types/project.route";
import { ProjectView } from "./project-view.client";

// Types come from the registered route module, even though its component lives
// in another file. params.projectId is string, inferred from the path in routes.ts.
export function ProjectPage({ params }: Route.ComponentProps) {
	return <ProjectView params={params} />;
}
```

The import is `./+types/project.route`, because **`project.route.ts` is the
registered module**; a page has no generated types of its own. `import type` adds
no runtime cycle. `Route.ComponentProps` types params and loader data from the
path and exports; the props themselves reach only the registered default export.

Here the Page adapts the shared `ProjectView`, whose `.client.ts` entry keeps
browser-only stores out of the build's prerender. A Framework-only page can hold
its UI directly.

Put `.react-router/types` in `include`, configure `rootDirs`, and run
`react-router typegen` before `tsc`. Never handwrite generated declarations or
cast around them.

## Always split the page

Every route is a `.route.ts` and a `.page.tsx`, including small ones.

`.route.ts` holds what the router runs and no JSX; `.page.tsx` holds the screen.
One shape means nobody decides per route, and a route moves between modes by
changing its `.route.ts` alone.

## The shared browser cache and initial load

The build prerenders the document; Query data exists only in browser memory.

```mermaid
flowchart TB
    subgraph buildTime["At build time"]
        prerender["Prerender root document and fallback"]
        html["Static HTML"]
        prerender -->|"produces"| html
    end
    subgraph browser["In the browser"]
        fallback["Initial fallback while loaders prepare the page"]
        loader["clientLoader"]
        cache["One browser Query client"]
        provider["Root Query provider"]
        page["Page queries"]
        fallback -->|"waits for"| loader
        loader -->|"warms"| cache
        provider -->|"provides the same client"| cache
        page -->|"reads through the provider"| cache
    end
    html -->|"loads as"| fallback
```

A second client in a loader would leave the page without the data the loader
prepared.

The root exports `Layout`, `HydrateFallback`, a provider component and a
server-safe `ErrorBoundary`. Even with `ssr: false` the build prerenders these, so
browser-only code stays behind `.client.ts` boundaries. The fallback shows until
the first loaders finish.

Adding SSR means deciding whether `clientLoader` runs during hydration, and how
server data reaches the browser cache ([server data](server-data.md#framework-mode-and-the-browser-cache)).
Never share one Query client across server requests.

## Session and failure behavior

An unauthorized session redirects to sign-in with the return URL; the API still
enforces authorization. Boundaries are native exports, not installed for you: add
one to a route when its failure should keep the shell on screen.

## Adopting the pattern

1. Keep shared services, Query options, URL parsers, stores, and feature components.
2. Register every route with `route()` or `layout()` in the default-exported
   `routes.ts` configuration.
3. Replace each `defineRoute` with native module exports: `clientLoader`,
   `clientMiddleware`, default component, and the required boundaries.
4. Type the registered component or its separate Page with the generated `Route`
   types. Use explicit default exports in registered modules.
5. Install the one browser Query client through the Framework root and share it
   with client loaders. Check browser-only imports during the SPA build.
6. Replace the manual router bootstrap with Framework configuration. Permit
   required default exports in lint rules for route and configuration modules.
7. Typecheck, test and build. Verify direct refresh, initial loading, navigation,
   the session guard, search params, typed params, cache reuse and boundaries.

## References

- [React Router routing](https://reactrouter.com/start/framework/routing)
- [Route module exports and props](https://reactrouter.com/start/framework/route-module)
- [How generated types work](https://reactrouter.com/explanation/type-safety)
- [TypeScript configuration and typegen](https://reactrouter.com/how-to/route-module-type-safety)
- [Automatic code splitting](https://reactrouter.com/explanation/code-splitting)
- [SPA rendering](https://reactrouter.com/how-to/spa)
- [Middleware](https://reactrouter.com/how-to/middleware)
