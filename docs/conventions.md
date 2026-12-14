# Conventions

The choices a capable engineer or agent can't infer, because any of several
answers would be reasonable. Each is here so every file in the codebase makes the
same one. Rules about competence (write clear names, handle errors) are left out
on purpose.

Part of the [app reference](README.md).

## Files

- **kebab-case file names, always.** `details-toggle.tsx`, `use-details.ts`. Case
  never differs between a file and its import, on any file system.
- **The role is a suffix.** `.route.ts`, `.page.tsx`, `.layout.tsx`,
  `.provider.tsx`, `.queries.ts`, `.mutations.ts`, `.service.ts`, `.store.ts`,
  `.slice.ts`, `.search.ts`, `.test.ts`. A role that exists gets its suffix; don't
  invent a new suffix without adding it to the relevant guide:
  [Data Mode routing](routing.md) or [Framework Mode routing](framework-routing.md).
- **A route folder is its role files plus one `lib/`.** `.route.ts`, `.page.tsx`,
  `.layout.tsx`, `.provider.tsx`, `.queries.ts`, `.mutations.ts`, `.store.ts`,
  `.search.ts` and their tests sit at the route root. Everything else the route
  owns (components, hooks, schemas, slices, pure functions) goes in `lib/`, flat
  until a component or capability has several files, then in a kebab-case
  folder: `lib/details/`. No `components/` folder.
- **Services live in a `src/lib` domain folder,** beside the domain's schema
  (`src/lib/tasks/tasks.service.ts`). `src/services.ts` exports a getter for each
  (`getTaskService`) that builds it on the first call; no service is built at
  module load. Only that file and tests import a service module. Route registries compose route modules. Tests and the reference’s Framework adapter can exercise or reuse the corresponding route. Other features use shared capabilities in `lib`.
- **Named exports by default.** Framework Mode requires default exports for its
  route components and configuration files; those are deliberate exceptions.
  For a separate page, explicitly import the named component in the route module,
  then `export default ProjectPage`. No barrel `index.ts` files; import from the file.
- **One main thing per file**, named after the file. Small private helpers may sit
  beside it.
- **About 200 lines is the signal to look for a second responsibility.** It is not
  a limit. Split when a file has two reasons to change, never to hit a number, and
  never into `utils.ts` or `helpers.ts`.
- **Tests sit beside the code** as `<file>.test.ts`.

In Data Mode, `.route.ts` owns `defineRoute`. In Framework Mode, `.route.ts`
exports the framework's runtime API and `routes.ts` alone registers routes. In
both, the screen is always a separate `.page.tsx`. See [routing](routing.md) and
[Framework Mode routing](framework-routing.md).

## Functions and components

- **`function` declarations for components, hooks and top-level functions.** Arrow
  functions for callbacks and inline arguments.
- **One props type per component**, declared just above it, named `<Component>Props`
  when it is exported or reused, inline when it is a field or two. A Framework
  route component uses the registered route module's generated
  `Route.ComponentProps`, including when the component lives in `.page.tsx`.
- **Views take data and callbacks; hooks return intent and status.** A callback is
  named for the intent (`archive`, `rename`), not the event (`onClick`).
- **Pass functions supplied as JSX attributes by reference.** This includes
  event handlers, render props such as `renderEmptyState`, and provider factories
  such as `create`. Use a module-level function or a callback supplied by a prop,
  hook, or factory.
- **Always use braces around control-flow bodies.** Wrap every `if`, `else`,
  `for`, `for…of`, `for…in`, `while` and `do…while` body, even a single
  statement, early return or multiline guard. Keep `else if` chains with a
  braced body on each branch. Prefer early returns to deep nesting.
- **Effects only synchronise with something outside React.** Derive during render;
  respond to events in handlers.
- **No `useMemo`/`useCallback` by default.** Add one for a measured cost or a
  required stable identity, with a comment saying which.

## Mutations and workflows

- Return `mutationOptions({...})` from each named module-level Query mutation
  factory, even with one caller. TypeScript checks option names and callback
  parameters there. The hook obtains the service operation, cache client and any
  navigation or UI effects and passes them explicitly. Keep cache settlement
  in the options so it runs even after the observer leaves. Exercise decisions
  such as refusal, rollback and redirect without mounting React.
- Model multi-step workflows as TypeScript discriminated unions. Pure functions
  take the current state and an event or input and return the next state and
  any requested work. The existing hook, slice or async runner applies the
  transition and runs effects. Query owns each mutation's pending state,
  result, error and settlement. Keep independent facts separate, such as an
  edit waiting while a previous save runs. Test transitions with plain values
  and use mounted tests for lifecycle behavior.

## Store lifetime

Choose the state owner first. A table, form, URL, Query cache or component may
already own the value. For shared client state that belongs to one project,
key the store provider by project ID and create the store once per mount.
A rerender of A keeps A's store. Opening B creates a fresh store. A pending
write for A settles against A and refreshes A's query keys. Work whose progress
must follow the user across screens belongs to an app-lifetime owner, as does
a device-wide preference such as theme. See [state ownership](state/README.md)
and [leaving during a request](state/commands.md#leaving-the-screen-during-a-request).

## Types

- **`type`, not `interface`**, unless declaration merging is needed.
- **No `any`, no non-null `!`, no `enum`.** Use `unknown` and narrow; use string
  unions.
- **Validate external values before narrowing them.** Inside typed Router or store adapters, explain any assertion required to preserve a relationship the library types lose.
- **Validate network, storage and URL values at entry.** Use schemas for structured payloads and infer their domain types. Small URL parameters can use a parser with explicit allowed values and a fallback.
- **Declare the contracts callers depend on.** Give service factories and shared boundary APIs explicit return types. Pages, hooks and thin adapters can infer theirs.

## Comments

- **Comments say why**, or state a constraint the code can't show. Never what the
  next line does.
- **Document public contracts whose purpose or constraints need explanation**, especially lifetime, error handling and cleanup. A self-explanatory export can stand on its name and type.
- **No commented-out code, no change history, no "new"/"old"/"fixed" notes.** Git
  holds those.
- **A `TODO` names what blocks it** and where the work is tracked, or it isn't
  written.

## Formatting and lint

The formatter decides formatting; nobody argues with it or disables it. Lint
enforces what it can, so these rules don't depend on being remembered:
`noDefaultExport` (with overrides for Framework route and configuration files),
`useFilenamingConvention` (kebab-case), `noExplicitAny`,
`noNonNullAssertion`, `noEnum`, `useBlockStatements`, plus the import restrictions in
[enforcement](state/enforcement-and-review.md). A rule is disabled per line, with
the reason beside it.
