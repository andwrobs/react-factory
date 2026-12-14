# App reference

```mermaid
flowchart TB
    accTitle: React application architecture
    accDescr: The router loads a page and prepares the same Query cache its features read. Feature hooks coordinate state and send requests through services and the API client.

    providers["App providers<br/>Share one Query client"] --> router["React Router<br/>Check access and load data"]
    router --> page["Page<br/>Compose features"]
    page --> connected["Connected component<br/>Bind the hook to the view"]
    view["View<br/>Render and emit actions"] <--> connected
    connected <--> hook["Feature hook<br/>Coordinate user actions"]

    subgraph inputs["UI, navigation and timing"]
        direction TB
        local["React<br/>Local UI state"] ~~~ form["TanStack Form<br/>Drafts and validation"]
        url["React Router<br/>URL, filters and history"] ~~~ pacer["TanStack Pacer<br/>Debounce and throttle"]
    end
    hook --> inputs
    hook --> store["Zustand<br/>Shared screen state"]
    hook --> cache["TanStack Query<br/>Server data and requests"]
    router -.->|Loader warms the cache| cache

    store --> commands["Shared commands"]
    cache --> requests["Queries and mutations"]
    commands --> services["Services<br/>List, rename or archive"]
    requests --> services
    services <--> api["API client<br/>HTTP, validation and errors"]
    api <--> backend["Backend<br/>Store and return records"]

    style inputs fill:transparent,stroke:#58a793
    classDef route fill:#e5edfc,stroke:#789bcc,color:#142f46
    classDef feature fill:#ede9fe,stroke:#9982cd,color:#142f46
    classDef state fill:#e1f5ef,stroke:#58a793,color:#142f46
    classDef server fill:#ffefd9,stroke:#cd9653,color:#142f46
    class providers,router,page route
    class view,connected,hook feature
    class url,local,pacer,form,store,cache,commands,requests state
    class services,api,backend server
```

## Follow one task

1. **Open a project.** The loader reads the project ID and sort order from
   the URL. The page reads the same Query cache entry the loader prepared.
2. **Toggle details.** The view calls `onToggle`. The feature hook connects
   it to the project's Zustand store. Opening the panel needs no HTTP request.
3. **Rename a task.** Form holds the draft. The hook submits a valid name
   through a Query mutation. The task service calls the API client.
4. **Switch from project A to B before the reply arrives.** B gets its own screen state.
   When A's write settles, the mutation invalidates A's cached data. B keeps
   its selection and draft.

Each feature uses only the owners it needs. The starter's autosave example
uses Pacer to schedule writes. Query tracks the request once it starts.

## Reference application

The examples use React 19, React Router 8, TanStack Query 5, TanStack Form, Zustand 5,
Zod 4 and TypeScript in strict mode. The main `src/` example uses Data Mode
(`createBrowserRouter`). The [Framework SPA variant](framework-routing.md)
uses the Vite plugin, native route modules, and generated types. One
example runs throughout: a project page at `projects/:projectId` that lists tasks,
with a details toggle. The project store demonstrates selection, details and
Archive coordination. Store tests exercise retry and late completion. The
mounted page shows the task list and toggle. The dialog flows in the guides
illustrate consumers of those store actions. Its source is under
`src/` beside these pages. A code block that starts with a file path is that
file; one marked `(excerpt)` is part of it, with `// …` where lines are left out.
Both are checked against the source.

## Pages

| Page | Covers |
| --- | --- |
| [Data Mode routing](routing.md) | Route, page and queries files, the `defineRoute` helper, loading, search params, the session guard, errors, pending UI, focus |
| [Framework Mode routing](framework-routing.md) | What differs from Data Mode, `routes.ts`, native `.route.ts` exports, generated page props, shared cache, SPA root, migration and checks |
| [Server data](server-data.md) | The API client, services, errors, the Query client, keys, reading, mutations |
| [State](state/README.md) | Who owns each kind of state, route stores, slices, ports, commands, persistence, focus scopes |
| [Session](session.md) | Who is signed in, how a session ends, per-person storage |
| [App shell](app-shell.md) | Composition roots, where code lives, capabilities, notices, dialogs, shell patterns |
| [Conventions](conventions.md) | File names, functions, types, comments, size: the choices an agent can't infer |
| [Testing](testing.md) | What to test at each level, and the route test utilities |
| [Recipes](recipes.md) | Step-by-step procedures, and a table of smells with their fixes |
| [Enforcement and review](state/enforcement-and-review.md) | Lint rules, review checklists, and the alternatives these rules replace |
| [Glossary](glossary.md) | Pictures of a store, slice, command, transition and port, then every term with one meaning each |

Start with this page, then [recipes](recipes.md) for the change in hand.

For a first reading, follow the [pictures in the glossary](glossary.md#the-pieces-in-pictures),
[state ownership](state/README.md), and then the
[command sequences](state/commands.md#one-confirmation-from-click-to-reply).

## Who owns what

React Router owns the URL, TanStack Query what the server holds, TanStack Form a
form's draft, a keyed route store one screen's shared state, and an app-lifetime
store what outlives every screen. The [ownership table](state/README.md#who-owns-what)
places every other kind of state.

## How a page works

```mermaid
flowchart TB
    navigation["URL, session guard, loader"]
    cache["Query cache: server data"]
    page["Page and its capabilities"]
    store["Route store: shared screen state"]
    write["Mutation or command"]
    service["Service and API client"]
    navigation -->|"warms"| cache
    navigation -->|"loads"| page
    cache -->|"read through feature hooks"| page
    store -->|"read through feature hooks"| page
    page -->|"local intents"| store
    page -->|"write intents"| write
    write -->|"calls"| service
    write -->|"invalidates after settlement"| cache
```

A map of responsibilities, not an import graph. [Route stores](state/route-stores.md#how-the-slices-connect)
shows the store's wiring; [server data](server-data.md#who-refreshes-the-cache)
shows the write loop.

1. **The guard** on the shell route makes sure there is a session before anything
   under it loads.
2. **The route's `load` or `clientLoader`** parses the URL and warms the cache
   with what the page can't render without.
3. **The page** reads that data from the cache with the same query options, and
   composes its capabilities.
4. **A capability** is a view, a feature hook and a connected component.
5. **A write** is a mutation when one hook observes it and a command slice when
   several capabilities do; either way it refreshes the cache.
6. **Leaving the subject** unmounts the screen's store. Leaving the session
   reloads the page.

## The decisions that shape everything else

1. **One owner per piece of state, and no copies.** Every stale-data bug is a copy
   that didn't hear about a change.
2. **Loaders warm the Query cache and return no data.** One cache means one way
   to refresh.
3. **Writes are Query mutations or command slices.** One write path means one way
   to invalidate.
4. **A store lives exactly as long as what it describes.** Keyed by subject, it
   needs no reset, no subject ids and no guards against late replies.
5. **Rules are pure functions**, where tests are cheap.
6. **Stores receive ports**, so they build from plain functions.
7. **The write refreshes the cache, and a failed write is classified once.**
   Uncertain is never shown as failed.
8. **Session change is a page load.** Nothing has to remember to reset.
9. **One of each:** one API client, one Query client, one storage adapter, one
   media-query adapter, one routing convention per mode, one place the route tree is
   assembled, one place services are built.
10. **A new pattern is a decision.** A lifetime, persistence mechanism or kind of
    coordination these pages don't have is decided and written down first.
