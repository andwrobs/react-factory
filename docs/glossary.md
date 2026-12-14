# Glossary

The terms the [app reference](README.md) uses. Each has one meaning throughout.
The pictures show what a store, slice, command, transition and port **are**, using
the project page; the tables after them are the quick lookup.

## The pieces in pictures

Boxes inside a larger box belong to it. Arrows are labeled with their relationship;
the diagrams do not show time passing. The
[command sequences](state/commands.md#one-confirmation-from-click-to-reply) do.

### Store: state and the actions that change it


```mermaid
flowchart TB
    subgraph store["Store"]
        actions["Actions: what you can ask it to do"]
        state["State: what it remembers now"]
        actions -->|"update"| state
    end
    consumer["Component or feature hook"]
    consumer -->|"calls"| actions
    state -->|"selected values"| consumer
```

The project store remembers selected task IDs; the tasks themselves belong to
Query. See [state ownership](state/README.md#who-owns-what) and
[route-store lifetime](state/route-stores.md#lifetime-keyed-by-the-subject).

### Slice: one capability's part of that store

Three parts of **one project store**, not three stores.

```mermaid
flowchart TB
    subgraph projectStore["One project store"]
        subgraph selectionSlice["Selection slice"]
            direction LR
            selectionState["selection: selected IDs"]
            selectionActions["actions.selection"]
            selectionActions -->|"updates only"| selectionState
        end
        subgraph detailsSlice["Details slice"]
            direction LR
            detailsState["details: panel state"]
            detailsActions["actions.details"]
            detailsActions -->|"updates only"| detailsState
        end
        subgraph archiveSlice["Archive slice"]
            direction LR
            archiveState["archive: dialog and request state"]
            archiveActions["actions.archive"]
            archiveActions -->|"updates only"| archiveState
        end
    end
```

In the store object, state keys sit beside one shared `actions` object. Slices
coordinate through callbacks the store wires. See [slices](state/route-stores.md#slices)
and [wiring](state/route-stores.md#how-the-slices-connect).

### Command: a write the user asks the server to carry out

Archive is a command; selecting tasks is a local action.

```mermaid
flowchart TB
    command["Command: archive these tasks"]
    intent["Intent: task IDs and an idempotency key"]
    progress["Request state: idle, sending, failed, uncertain"]
    effect["Async work: send the write to the server"]
    command -->|"describes the write with"| intent
    command -->|"tracks progress with"| progress
    command -->|"is carried out by"| effect
```

A command is the write, not a container: a mutation, a command slice or an
app-lifetime owner runs it, depending on who observes it ([commands](state/commands.md)).

### Transition and step: a decision expressed as data


```mermaid
flowchart TB
    inputs["Current state and intent"]
    transition["Pure transition: confirmArchive"]
    subgraph step["Step: plain data"]
        nextState["next: state to apply"]
        request["send: optional request to execute"]
    end
    inputs -->|"arguments"| transition
    transition -->|"returns"| nextState
    transition -->|"may also return"| request
```

Returning the step does no I/O; the slice applies `next` and calls the port for
`send`. A disallowed confirmation returns no step
([confirmation sequence](state/commands.md#one-confirmation-from-click-to-reply)).

### Port: a function supplied from outside


```mermaid
flowchart TB
    provider["Project provider"]
    slice["Archive slice"]
    port["Port: sendArchive(intent)"]
    service["Task service"]
    cache["Query client"]
    provider -.->|"supplies implementation"| port
    slice -->|"calls"| port
    port -->|"sends write through"| service
    port -->|"refreshes affected data through"| cache
```

The slice receives `sendArchive`, not the service or Query client
([ports](state/route-stores.md#ports)).

### Follow the pieces in motion

- [One confirmation, from click to reply](state/commands.md#one-confirmation-from-click-to-reply)
- [Leaving the screen during a request](state/commands.md#leaving-the-screen-during-a-request)
- [Starting and stopping a subscription](state/environment-and-focus.md#subscription-lifetime)
- [Writing and refreshing server data](server-data.md#who-refreshes-the-cache)
- [Navigation, app lifetime, and persistence](state/app-state-and-persistence.md#navigation-and-reload)

## Ownership and lifetime

| Term | Meaning |
| --- | --- |
| Owner | The one place a piece of state lives and is changed. |
| Lifetime | How long state exists: a component's, one subject on screen, the tab, or this browser across reloads. |
| Server data | What the server holds, and anything computed from it. Also called remote data. |
| URL state | What Back, reload and a shared link should restore, kept in the path and search params. |
| Client state | State the server doesn't hold: a selection, an open panel, a request in progress. |
| Derived state | A value computed where it is read, never stored. |
| Mirror | A copy of a value another owner holds. Allowed only when a change in the value is a transition for the store. |
| Screen | What one route renders. Also called a page. |
| Subject | What a screen describes: the project a project page shows. A screen with no subject describes the route itself. |
| Capability | One thing a screen or the app does, in its own folder under the route's `lib/` or in `src/lib`. |
| Key (React) | The `key` prop on a store's provider, set to the subject's id. A new key remounts everything under it with a new store. |

## Routing

| Term | Meaning |
| --- | --- |
| Data Mode route | `<route>.route.ts`: the path, `load`, an optional guard and the lazy page import, built with `defineRoute`. |
| Framework route module | `<route>.route.ts`: the registered module with native exports such as a default component, `clientLoader` and `ErrorBoundary`. |
| Page | The screen a route renders, in `<route>.page.tsx`. It reads data and the URL and composes capabilities. |
| Generated route types | Framework Mode's `Route` types for a registered module, produced by `react-router typegen`. |
| Queries file | `<name>.queries.ts`: query keys and options. `.mutations.ts` sits beside it. |
| Provider file | `<route>.provider.tsx`: binds a route-private initializer and provides the store, keyed by the subject. |
| Data Mode `load` | The `defineRoute` callback that warms the Query cache before the page renders and returns nothing. |
| Framework `clientLoader` | A native route export that loads in the browser. Here it warms the shared browser cache and returns `null`. |
| Framework `loader` | A native route export that runs on the server or during prerendering and returns loader data. |
| Warm | To put data in the Query cache before the component that reads it renders. |
| Middleware | A function that runs before every loader beneath its route, in order. |
| Guard | The shell's middleware that requires a session before any signed-in page loads. |
| Shell | The layout route around every signed-in page: navigation, the progress indicator, app-wide UI. |
| Search params | The `?name=value` part of the URL, named, parsed and written by the route's search module. |
| Search module | `<route>.search.ts`: the schema for a route's search params, its parser and its hook. |
| Filter | A search param that refines what a page shows (sort, a tag). Changing it replaces the history entry. |
| Place | A search param that is somewhere the user went (an open preview, a tab). Changing it adds a history entry. |
| Error boundary | A route's `ErrorBoundary`: what renders when its loader or component throws. |
| Pending | A navigation whose loader hasn't finished. The current page stays on screen. |
| Revalidation | The router running loaders again. It does not invalidate Query. |

## Server data

| Term | Meaning |
| --- | --- |
| API client | The one module that calls `fetch`. It resolves to data or throws an `ApiError`. |
| Service | A stateless set of functions, one per API call, built by a factory from the API client. |
| Composition root | The one place something is built and handed out: `services.ts`, `app.tsx` or Framework `root.tsx`, `routes.ts`, a route's store initializer. |
| Query options | A query's key and fetch function in one object, shared by the loader and every component that reads it. |
| Query key | The array that names a cache entry. It includes everything that changes what the server returns. |
| Key factory | The object that builds a domain's keys from broad to narrow, so a write can invalidate a prefix. |
| Cache | Query's store of server data, keyed by query key. |
| Stale | Cached data older than its `staleTime`. It is still shown, and refetched when next read. |
| Invalidate | To mark cached data stale so it refetches. Only the write that changed it does this. |
| Optimistic update | Showing a change before the server confirms it, and reverting it if the server refuses. |
| Transient failure | No reply, or a 5xx. Worth one automatic retry for a read; never for a write. |
| Classifier | `classifyFailure`: the one function that says whether a failed write is failed or uncertain. |

## Stores

| Term | Meaning |
| --- | --- |
| Store | A Zustand store: state, plus the actions that change it. |
| Route store | A store for one screen's shared client state, created for one subject and dropped when that subject leaves the screen. |
| App-lifetime store | A store that outlives every screen, built once with Zustand's `create` in a `src/lib` capability. Also called a global store. |
| State | The data in a store. In a route store its keys are slice names. |
| Action | A function on a store that changes its state, under the store's one `actions` object. |
| Selector | The function a component passes to a store hook to pick the value it renders and re-renders on. |
| Slice | One capability's part of a route store: one key of state and one key of actions, created by `create<Capability>Slice`. |
| Slice scope | What a slice receives for reaching the store: `get()` and `set(next, action)` for its own key only. `scope("key")` makes one. |
| `start` | A function beside `actions` that begins a store's subscriptions and returns the function that stops them. |
| Creator | The function that builds a store: `createXStore(deps)`. It has no side effects. |
| Kit | `~/lib/route-store`: the context, provider, hooks and slice scopes every route store is built with. |
| Provider | The component that creates a route store and makes it available to everything under it. |
| Registration | How a screen contributes to an app-lifetime store: an effect registers while the screen is mounted, and its cleanup withdraws. |
| Pending question | A question work is waiting on, held in an app-lifetime store: state holds what to show, and the promise's resolver stays private. |

## Dependencies

| Term | Meaning |
| --- | --- |
| Deps | The single argument a store or slice creator takes, holding everything it needs from outside. |
| Port | One dependency, named for what the store needs (`sendArchive(intent)`, `newKey()`, `dockedOpen.get()`). The provider supplies the real one; a test supplies a plain function. |
| Read through | Calling a port for a current outside value when an action needs it, instead of keeping a copy. |
| Adapter | The one module allowed to touch a browser API: the storage adapter for `localStorage`, the media-query adapter for `matchMedia`. |

## Capabilities

| Term | Meaning |
| --- | --- |
| View | A component that renders what it is given and reports what the user did, with no store, query or router hook. |
| Feature hook | A hook that joins one capability's owners and returns what its view renders and the intents it can raise. |
| Connected component | The component that binds a feature hook to its view. It is what a page renders. |
| Intent | What the user asked for, as plain data or a named function: the tasks to archive; `archive`, `retry`, `discardDraft`. |
| Notice | A short message about work that finished away from where the user is looking. |

## Transitions and commands

| Term | Meaning |
| --- | --- |
| Transition | A pure function that takes state and an intent and returns the next state. |
| Step | What a command's transition returns: the next state and, when there is one, the request to send. |
| Command | A write: something the user does that the server must carry out. |
| Mutation | A command with one observer, run by `useMutation` in a feature hook. |
| Command slice | A slice that runs a command several capabilities observe, applying steps and sending through a port. |
| Request state | Where a request stands: idle, sending, failed or uncertain. It lives where its observers are. |
| Idempotency key | An id sent with one request, so the server recognizes a retry as the same request. |
| Settled result | What a sending port resolves to: done, failed with a reason, or uncertain. |
| Failed | The server refused (a 4xx), and nothing changed. |
| Uncertain | No readable reply arrived, so the server may or may not have done the work. |
| Awaited reply | The reply to the request currently in state, matched by its key. |
| Late reply | A reply that arrives after its request was superseded or its store dropped. |
| Claim | To read a one-shot request from state and clear it in the same action, so it is carried out once. |

## Session and persistence

| Term | Meaning |
| --- | --- |
| Session | Who is signed in. Server data, read through a query. |
| Viewer | The signed-in person, as browser storage sees them. Every persisted key ends in their id. |
| Session end | Signing out, a protected 401, or another tab signing out. Always a page load to sign-in. |
| Return path | Where to go after signing in: a path on this site, never a full URL. |
| Persistence path | Zustand's `persist` with `partialize`, over the storage adapter: the one way anything survives a reload. |
| `partialize` | The `persist` option that names exactly which state is kept. |
| Store hydration | Loading a persisted store's saved values, deferred (`skipHydration`) until the viewer is known. Not React or Query hydration. |
| Migration | Bringing values saved under an older `version` forward to the current shape, in `migrate`. |
| Setting | A choice the viewer would expect on another device: a view, a density, a panel left open. Also called a preference. |
| Device memory | What this browser remembers and no other should: expanded tree nodes, recent items. |

## Environment and focus

| Term | Meaning |
| --- | --- |
| Environment | Facts about the browser the app reacts to: breakpoints, pointer type. |
| Docked | A panel shown as a column beside the content on a wide screen; an overlay on a narrow one. |
| Focus target | An element focus may move to. |
| Focus scope | The named focus targets one screen's capabilities share, kept outside the store. |
| Focus intent | A serializable note in store state that focus is owed somewhere (`focusRequest: "return"`). |

## Testing

| Term | Meaning |
| --- | --- |
| Network boundary | `fetch`, the only thing a route test replaces. |
| Stub | A stand-in reply for a request, keyed by method and path. |
| Route test | A test that renders a route through the router with stubbed replies and asserts what the user sees. |
| Rendered check | Looking at the running app at desktop and phone sizes, with a keyboard, before calling UI work done. |
