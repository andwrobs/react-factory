# Enforcement and review

Part of the [app reference](../README.md).

## What runs in verification

Run `npm run check` in the reference or `npm test` in a generated app. Both run
Biome and a TypeScript syntax check before the production build.

| Check | Scope |
| --- | --- |
| Control flow | Biome's `useBlockStatements` rejects unbraced conditionals and loops, including single-statement guards. |
| Biome | Checks filenames, named exports with Framework exceptions, type definitions, explicit `any`, non-null assertions and enums in configured sources. In application TSX, pass functions used as JSX attributes by reference. The callback check covers event handlers, render props and provider factories. A library render function passed as a child has a different syntax. |
| Import boundaries | Resolves relative and `~/` paths in literal imports, type imports, re-exports and literal dynamic imports. Checks route privacy, UI dependencies, service module imports, service getters in TSX, and configuration-only Router imports. Route registries can compose route modules and route lists. |
| Mutation options | Rejects object literals passed directly to React Query's `useMutation`, including named aliases and namespace imports. Review factory scope, dependencies and pure transitions separately. |
| Store boundaries | Checks route imports of Zustand's bound store creator, direct Query and service dependencies in route stores and slices, sibling slice imports and common explicit DOM/ref types. |
| Reference browser adapters | Checks storage and media-query identifiers in both reference source trees. Storage belongs in preferences and media queries in the media adapter. The settings store is private to preferences. |

The source checker scans production TypeScript in `src`, plus `framework/src`
in the reference. Its fixtures include permitted imports and violations from
nested paths. Computed imports, inferred types and behavior still need review.
Inspect the [reference configuration](../../biome.json) and
[boundary checker](../../scripts/check-boundaries.mjs) for exact patterns.

## What the checks miss

The JSX check covers specific syntax, so review callback ownership even when a
local function has been given a name. The reference treats explicit `any` and
non-null assertions as errors; the starter reports both as warnings.

## Reviewing a store change

1. Which row of the ownership table is this state? If none fits, stop and decide.
2. Does anything in state repeat what Query, the URL, a form, a setting or the
   environment already holds? If it mirrors an outside value, is a change in that
   value a transition for this store?
3. Is the store keyed by its subject, with no subject id in state and no reset
   action?
4. Does every new piece of route store state pass the test: two capabilities read
   it, or another capability's action changes it?
5. Does each slice own one key, import nothing that reaches out, and reach other
   capabilities only through deps?
6. Is every dep a port named for the need, with no Query client, service, store or
   adapter passed whole?
7. Are the rules pure functions beside the slice, and is the store file only
   composition?
8. For a write: who observes it? Does its shape match, and does only the awaited
   reply change what shows?
9. Is anything persisted outside `persist` over the storage adapter, or a setting
   reached through its store object?
10. Does any DOM node or ref type appear in a store or slice?
11. Do the tests build their own store from plain functions and assert state and
    port calls, not hook internals?
12. Does the change add a second way to do something these pages already cover?

## Reviewing routes and the session

The audit checklist covers data ownership, writes, views and composition roots in
any app. These checks are specific to this reference's routing.

1. Is URL state parsed in the route's search module, with filters replacing and
   places pushing?
2. In the Data Mode app, does session handling stay in the shell guard and Query
   handler? In Framework Mode, do native guards enforce the required ordering,
   without assuming parent loaders run before children?
3. For Framework routes, is every route registered in `routes.ts` with a module
   path relative to `appDirectory`? Is each a `.route.ts` with native exports and
   an explicit `export default`, plus a `.page.tsx` typed with the registered
   module's generated props?
4. Did the Framework type-generation, type-check and build commands pass, and
   was the route integration checked through the framework?

## Alternatives these rules replace

Each of these is a reasonable first idea. Keep the reasons, so the idea isn't
tried again without new evidence.

| Alternative | Why not |
| --- | --- |
| One global store per screen, with `reset()` on leaving | The store has to simulate its own lifetime: every new piece of state must be added to the reset, every request needs a guard against replies from the last visit, and tests reset shared state by hand. |
| A route store that spans subjects (one store for every project visited) | State needs a subject id on every piece and a "settle" action per capability to end what the last subject left open. Anything added without the id leaks between subjects. |
| Swapping the store under a mounted tree when the subject changes | Component state under it (a popover, a form draft, scroll) still belongs to the last subject. `key` resets both at once. |
| A store per capability | Capabilities then need each other's stores, or a hook that coordinates them, and one screen has several lifetimes to key. |
| Slices merged into one flat state object | Key collisions are silent, state doesn't say who owns it, and every slice can read and write every other. |
| Importing app stores, services and the Query client into route stores | The store can't be built in a test without the real ones, and it is tied to their shape. When a setting moves to the server, every importing slice changes. |
| Passing whole objects as deps (a Query client, a service, another store's API) | Better than importing, but still hands over everything the object can do, and narrowing a store's API to `getState` still exposes every action. |
| Copying a setting into route state and writing it back | The copy is stale as soon as anything else changes the setting, and two places answer the same question. |
| Passing only a setter into the store | The store can write the value but not read it, so "is it open?" is decided in two places. |
| Coordinating two stores from a hook | The workflow's decision ends up in a hook, where it can't be tested as a transition and a second caller has to repeat it. |
| A hand-written `localStorage` module beside `persist` | A second persistence path: two mechanisms, two failure modes, and values that can disagree. |
| Passing environment values (a breakpoint) into every action | Every caller has to know the value, and two callers can disagree. |
| DOM nodes or refs in the store | Unserializable, visible to devtools, and written from outside actions. They need an exception in every rule. |
| The mutation cache for every write | A screen workflow then keeps its dialog state in the store and its request state in the cache, and a hook has to keep the two in step. Right for writes with one observer. |
| Hand-rolling context, provider and hooks in each store file | Every store repeats the same code, and each copy gets the mount effect or the missing-provider error slightly different. |
