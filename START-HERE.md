# React architecture for a shared workspace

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

Start with [one task from page load to a late reply](docs/README.md#follow-one-task).

Open the folder containing `.github/` and the application repositories in VS Code. Start a chat there. Name the target app by its folder path so the assistant knows which repository owns the work.

## First conversation

Replace `app-1` with a path relative to the workspace root.

> Audit `app-1/` using `.github/references/react/START-HERE.md`. Read the app's own instructions and decisions first. Follow the audit guide and checklist. Trace a real read and write, including a failure or navigation during the write. Give me prioritized findings with file and line evidence, tests, and the smallest proposed fixes. Report only. Do not edit files, install dependencies, or change any repository.

For a comparison, name both apps and request a separate assessment for each. Keep application findings out of the shared reference.

## After reviewing the findings

> Implement finding 2 in `app-1/` only. Reproduce it first, add a regression test, and run that app's checks. Keep the shared reference and sibling apps unchanged. Report the changed paths, verification results and remaining risks.

## Optional standing instruction

Add the following paragraph to the workspace instructions your assistant already reads. For Codex, you can use `AGENTS.md` at the workspace root. If your root instructions already point into the shared AI repository, keep the paragraph there. You can also use the explicit prompt above without changing any instructions.

```md
For React architecture work, read .github/references/react/START-HERE.md
relative to the workspace root. Identify the target app and read its own
instructions and decisions first. Use the shared examples for comparison.
Keep changes, Git operations and verification scoped to the requested app.
If the target is ambiguous, ask which app to use.
```

## What to read

| Goal | Open |
| --- | --- |
| Audit an app or apply a selected task | [Audit prompts](audit/START-HERE.md) and [review checklist](audit/REVIEW.md) |
| Understand the overall architecture | [Overview](docs/README.md) and [glossary](docs/glossary.md) |
| Review ownership and state lifetime | [State guide](docs/state/README.md) and [commands](docs/state/commands.md) |
| Trace API calls, writes and authentication | [Server data](docs/server-data.md) and [session](docs/session.md) |
| Match the app's routing model | [Data Mode](docs/routing.md) or [Framework Mode](docs/framework-routing.md) |
| Plan a change and its tests | [Conventions](docs/conventions.md), [recipes](docs/recipes.md) and [testing](docs/testing.md) |
| Inspect a real implementation | [Project screen](src/routes/project/), [Framework routes](framework/src/routes/), [task mutations](src/lib/tasks/tasks.mutations.ts) and [tests](src/lib/tasks/tasks.mutations.test.ts) |
| Investigate autosave timing | [Queue](examples/autosave/save-queue.ts), [hook](examples/autosave/use-throttled-autosave.ts) and [mounted tests](examples/autosave/pacer.route.test.tsx) |

## Keeping the reference current

The shared copy lives in `.github/references/react/`. Reading it requires no installation; it holds docs and source, not package or build files. The autosave files are excerpts from the starter and use its imports. They illustrate behavior and are independent of the reference app.

For an update, replace this directory with the new copy and review the diff in the `.github` repository. Keep workspace-specific notes outside `react/` so the snapshot can be replaced as a unit. [Compare content fingerprints](SOURCE-REVISION.txt) to see whether two versions contain the same files.
