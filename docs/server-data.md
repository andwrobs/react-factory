# Server data

Part of the [app reference](README.md). TanStack Query owns server data: this page
covers the request path, failures, cache keys and refresh, and writes with one
observer. Writes that several capabilities observe are [commands](state/commands.md).
Owning data in Query is this reference's policy; a Framework Mode app can use
native loader data and actions instead.

## The path of a request

```text
component → query options or mutation → service → API client → fetch
```

Dependencies point one way. A component never calls a service; a service knows
nothing about Query, stores or React.

**The API client** is the only code that calls `fetch`.

```ts
// src/lib/api/api-client.ts
import type { z } from "zod";
import { ApiError } from "./api-error";

/**
 * Sends one request. Resolves to the reply's data or throws one `ApiError`;
 * an abort passes through. A generated client can replace this as long as it
 * keeps that contract.
 */
export async function request<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}): Promise<T> {
	let response: Response;
	try {
		response = await fetch(path, {
			credentials: "same-origin",
			...init,
			headers: { "Content-Type": "application/json", ...init.headers },
		});
	} catch (cause) {
		if (init.signal?.aborted) {
			throw cause;
		}
		throw new ApiError("network", undefined, { cause });
	}
	if (!response.ok) {
		throw new ApiError("http", response.status);
	}
	try {
		const body: unknown = response.status === 204 ? undefined : await response.json();
		return schema.parse(body);
	} catch (cause) {
		if (init.signal?.aborted) {
			throw cause;
		}
		throw new ApiError("invalid-response", response.status, { cause });
	}
}

export type ApiClient = { request: typeof request };
```

With an API contract, generate the client from it; it still throws one error type.

**A service** is a stateless set of functions, one per API call, built by a factory
from the client so a test can pass a fake.

```ts
// src/lib/tasks/tasks.service.ts
import type { ApiClient } from "~/lib/api/api-client";
import { archiveReplySchema, taskListSchema, taskSchema, type Task, type TaskOrder } from "./tasks";

/** Task operations available to query and command owners. */
export type TaskService = {
	list(projectId: string, order: TaskOrder, signal?: AbortSignal): Promise<Task[]>;
	rename(input: { taskId: string; name: string }): Promise<Task>;
	star(input: { taskId: string; starred: boolean }): Promise<Task>;
	archive(intent: { key: string; taskIds: readonly string[] }): Promise<{ archived: string[] }>;
};

/** Stateless: every function is one API call. Knows nothing about Query or stores. */
export function createTaskService({ request }: ApiClient): TaskService {
	return {
		list: (projectId, order, signal) =>
			request(`/api/projects/${projectId}/tasks?order=${order}`, taskListSchema, { signal }),
		rename: (input) =>
			request(`/api/tasks/${input.taskId}`, taskSchema, {
				method: "PATCH",
				body: JSON.stringify({ name: input.name }),
			}),
		star: (input) =>
			request(`/api/tasks/${input.taskId}`, taskSchema, {
				method: "PATCH",
				body: JSON.stringify({ starred: input.starred }),
			}),
		archive: (intent) =>
			request("/api/tasks/archive", archiveReplySchema, {
				method: "POST",
				headers: { "Idempotency-Key": intent.key },
				body: JSON.stringify({ taskIds: intent.taskIds }),
			}),
	};
}
```

**The composition root** exports one getter per service, built on first call.

```ts
// src/services.ts
import { request } from "~/lib/api/api-client";
import { once } from "~/lib/once/once";
import { createSessionService } from "~/lib/session/session.service";
import { createTaskService } from "~/lib/tasks/tasks.service";

// The composition root for services. Each export is a getter that builds its
// service on the first call; nothing is built when this module loads.
// Everything else calls these getters.
const api = { request };

export const getSessionService = once(() => createSessionService(api));
export const getTaskService = once(() => createTaskService(api));
```

## Errors

Every failed call is an `ApiError` with a kind. Code asks questions of it
(`isNotFound`, `isOffline`) and never inspects status codes itself.

```ts
// src/lib/api/api-error.ts (excerpt)
export type ApiErrorKind =
	/** No reply: offline, a dropped connection, a timeout. */
	| "network"
	/** The server replied with an error status. */
	| "http"
	/** The server replied with something this client can't read. */
	| "invalid-response";
// …
export const isUnauthorized = (error: unknown) => statusOf(error) === 401;
export const isNotFound = (error: unknown) => statusOf(error) === 404;
export const isForbidden = (error: unknown) => statusOf(error) === 403;
export const isOffline = (error: unknown) =>
	error instanceof ApiError && error.kind === "network";

/** Worth one more try: no reply, or the server failed. Never a 4xx. */
export const isTransient = (error: unknown) =>
	error instanceof ApiError &&
	(error.kind === "network" || (error.status ?? 0) >= 500);
// …
/**
 * How a write that threw should be shown. The server said no (a 4xx): failed,
 * and nothing changed. Anything else, it may have done the work: uncertain.
 */
export function classifyFailure(
	error: unknown,
): { status: "failed"; reason: FailureReason } | { status: "uncertain" } {
	const status = statusOf(error);
	if (status === undefined || status < 400 || status >= 500) {
		return { status: "uncertain" };
	}
```

`classifyFailure` is the one rule for what a failed **write** means:

| What came back | Means | Show |
| --- | --- | --- |
| A 4xx | The server refused, and nothing changed | Failed, with the reason; the user can fix it and try again |
| No reply, a 5xx, or an unreadable reply | The server may or may not have done the work | Uncertain: say so, and offer to try again under the same idempotency key |

Showing an uncertain write as failed invites the user to repeat something that may
have happened. Every mutation and command port uses this one function.

## The Query client

Registering `handlesUnauthorized` makes TypeScript check the flag in both the
sign-in factory and the global error handler.

```ts
// src/lib/query/query-client.ts
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { isTransient, isUnauthorized } from "~/lib/api/api-error";
import { sessionExpired } from "~/lib/session/sign-in-redirect";

declare module "@tanstack/react-query" {
	// biome-ignore lint/style/useConsistentTypeDefinitions: Query's Register requires declaration merging.
	interface Register {
		mutationMeta: { handlesUnauthorized?: boolean };
	}
}

// A 401 can arrive at any moment, not only while a page loads, so it is
// handled here except for the shell's session probe and credential refusals.
function onError(error: unknown, key?: readonly unknown[]) {
	if (isUnauthorized(error) && key?.[0] !== "session") {
		sessionExpired();
	}
}

/**
 * Builds the app's Query client. `app.tsx` makes one and hands it to the
 * routes and the provider; each test makes its own.
 */
export function createQueryClient() {
	return new QueryClient({
		queryCache: new QueryCache({
			onError: (error, query) => onError(error, query.queryKey),
		}),
		mutationCache: new MutationCache({
			onError: (error, _variables, _result, mutation) => {
				if (mutation.meta?.handlesUnauthorized !== true) {
					onError(error);
				}
			},
		}),
		defaultOptions: {
			queries: {
				// Long enough that a loader and the page it feeds share one fetch.
				staleTime: 30_000,
				retry: (failures, error) => failures < 1 && isTransient(error),
			},
			// A write is retried by the user, under the same idempotency key.
			mutations: { retry: false },
		},
	});
}
```

- **In Data Mode, one client created in `app.tsx` and passed in**, so each test
  creates its own.
- **A `staleTime` above zero**, or the component mounting after the loader fetches
  again.
- **Retry reads once, and only when retrying could help.**
- **Never retry writes automatically.** A retry is the user's decision.
- **A protected 401 expires the session.** Sign-in handles a rejected password
  locally ([session](session.md)).

### Framework Mode and the browser cache

`clientLoader` awaits `ensureQueryData(options)` on the one browser client that
`root.tsx` provides, and returns `null`. A server `loader` can't warm the browser
cache: dehydrate a per-request client and hydrate the browser one, or make
`loaderData` the owner instead, never both. See [Framework Mode routing](framework-routing.md).

## Keys and options

Keys and query options live in `.queries.ts` files, never inline: a route's in
`<route>.queries.ts`, shared ones in the domain's file under `src/lib`. The file
keeps that name even when it holds one query.

```ts
// src/lib/tasks/tasks.queries.ts
import type { TaskOrder } from "./tasks";

/**
 * Every key for tasks, from broad to narrow. Invalidating a key refreshes
 * everything under it, so a write names the broadest key it could have changed.
 * Shared here because more than one route reads tasks.
 */
export const taskKeys = {
	all: ["tasks"] as const,
	project: (projectId: string) => [...taskKeys.all, projectId] as const,
	list: (projectId: string, order: TaskOrder) =>
		[...taskKeys.project(projectId), "list", order] as const,
};
```

```ts
// src/routes/project/project.queries.ts
import { queryOptions } from "@tanstack/react-query";
import { taskKeys } from "~/lib/tasks/tasks.queries";
import type { TaskOrder } from "~/lib/tasks/tasks";
import { getTaskService } from "~/services";

/** The project's tasks. The loader and the page both use it, so they share one cache entry. */
export function projectTasksOptions(projectId: string, order: TaskOrder) {
	return queryOptions({
		queryKey: taskKeys.list(projectId, order),
		queryFn: ({ signal }) => getTaskService().list(projectId, order, signal),
	});
}
```

- **Hierarchical keys.** `taskKeys.project(id)` is a prefix of every list and
  detail under that project, so one invalidation refreshes all of them.
- **Everything that changes the result is in the key**, or two results share one
  cache entry.
- **`queryFn` passes Query's `signal`** to the service, so a query nobody waits for
  is cancelled.

## Reading

| In | Use |
| --- | --- |
| A page, for data its `load` or `clientLoader` awaited | `useSuspenseQuery(options)` |
| A component, for data that may be absent or is secondary | `useQuery(options)`, or `useSuspenseQuery` under its own `<Suspense>` |
| A route's `load` or `clientLoader` | `queryClient.ensureQueryData(options)` ([routing](routing.md#loading-data)) |
| Derived values | `select` in the options, or a pure function at the call site. Never a second piece of state. |
| Long lists | `useInfiniteQuery` with the server's cursor. Pages stay in the cache; the cursor is never copied out. |

Never copy query data into a store, component state or an effect.

## Writing: a mutation

A write that one hook starts and shows is a mutation. Its options come from a
named module-level `mutationOptions` factory in the domain's `.mutations.ts`; the
hook supplies dependencies and observes the result. Test rollback and refresh
through the options, including settlement after the observer leaves.

```ts
// src/lib/tasks/tasks.mutations.ts
import { mutationOptions, type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { getTaskService } from "~/services";
import { taskKeys } from "./tasks.queries";
import type { Task, TaskOrder } from "./tasks";

/** Renames a task, then refreshes every list and detail in its project. */
export function renameTaskOptions(
	queryClient: QueryClient,
	projectId: string,
	rename: ReturnType<typeof getTaskService>["rename"],
) {
	return mutationOptions({
		mutationFn: rename,
		// Whatever happened, show what the server holds.
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: taskKeys.project(projectId) }),
	});
}

export function useRenameTask(projectId: string) {
	return useMutation(renameTaskOptions(useQueryClient(), projectId, getTaskService().rename));
}

/**
 * Stars a task and shows it at once. Optimistic because it is one field, the
 * server rarely refuses, and putting it back is exact.
 */
export function starTaskOptions(
	queryClient: QueryClient,
	projectId: string,
	order: TaskOrder,
	star: ReturnType<typeof getTaskService>["star"],
) {
	const key = taskKeys.list(projectId, order);
	return mutationOptions({
		mutationFn: star,
		async onMutate({ taskId, starred }) {
			// A refetch already in flight would overwrite the optimistic value.
			await queryClient.cancelQueries({ queryKey: key });
			const before = queryClient.getQueryData<Task[]>(key);
			queryClient.setQueryData<Task[]>(key, (tasks) =>
				tasks?.map((task) => (task.id === taskId ? { ...task, starred } : task)),
			);
			return { before };
		},
		onError: (_error, _input, context) => {
			queryClient.setQueryData(key, context?.before);
		},
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: taskKeys.project(projectId) }),
	});
}

export function useStarTask(projectId: string, order: TaskOrder) {
	return useMutation(starTaskOptions(useQueryClient(), projectId, order, getTaskService().star));
}
```

A form that drives a mutation stays in its capability:

```ts
// src/routes/project/lib/rename/use-rename-form.ts
import { useForm } from "@tanstack/react-form";
import { z } from "zod";
import { classifyFailure } from "~/lib/api/api-error";
import { useRenameTask } from "~/lib/tasks/tasks.mutations";
import type { Task } from "~/lib/tasks/tasks";

const schema = z.object({ name: z.string().trim().min(1, "Give the task a name.") });

/**
 * The rename form. The form owns the draft and its validation; the mutation
 * owns the request; this hook is the only place they meet.
 */
export function useRenameForm(projectId: string, task: Task, onRenamed: () => void) {
	const rename = useRenameTask(projectId);
	const form = useForm({
		defaultValues: { name: task.name },
		validators: { onSubmit: schema },
		async onSubmit({ value }) {
			// A failure stays in `rename.error`; the draft is kept so the user can retry.
			await rename.mutateAsync({ taskId: task.id, name: value.name.trim() });
			onRenamed();
		},
	});
	return {
		form,
		saving: rename.isPending,
		/** What to say about the last attempt, if it didn't work. */
		failure: rename.error ? classifyFailure(rename.error) : null,
	};
}
```

- **One submission owner.** Only the form submits; `saving` blocks a double submit.
- **The form owns the draft, the mutation owns the request.** A failed save keeps
  the draft.
- **`onSettled` invalidates** whatever the outcome; after an uncertain write the
  cache is the only way to find out what happened.

### Who refreshes the cache

The write does, and nothing else: a mutation in `onSettled`, a command port in
`finally`. Invalidate the broadest key the write could have changed; one extra
refetch costs a request, one missed shows something false.

For Archive, the provider-supplied port owns the write and the invalidation:

```mermaid
sequenceDiagram
    participant slice as Archive slice
    participant port as sendArchive port
    participant service as Service and API
    participant cache as Query cache
    participant ui as Task list
    slice->>port: sendArchive(intent)
    port->>service: archive(intent)
    service-->>port: Archived task IDs
    port->>cache: Invalidate project queries in finally
    cache->>service: Refetch active task-list query
    service-->>cache: Current tasks
    cache-->>ui: Updated query data
    cache-->>port: Invalidation settles
    port-->>slice: done with archived IDs
```

The slice uses the result for its dialog, notice and selection; the list still
reads tasks from Query. Inactive queries are marked stale, not refetched.

### Optimistic updates

Show a change before the server confirms it only when all three hold: it is one
field, the server almost never refuses it, and putting it back is exact.
`useStarTask` above is the shape.

Everything else shows pending. Optimistic edits to lists the server orders, pages
or filters force the client to predict sorting and filter matches.

Apart from this and the write's own `onSettled`, nothing calls `setQueryData`.

## Rules in one list

1. Under this reference's data policy, Query is the only owner of server data.
2. One API client, one error type, one classifier for failed writes.
3. Services are stateless and built in one composition root.
4. Keys come from a factory, are hierarchical, and include everything that changes
   the result.
5. Data Mode `load` or Framework `clientLoader` warms the browser cache;
   components read it with the same options. Server loaders need a hydration path.
6. The write refreshes the cache, broadly.
7. Optimistic only for cheap, exact, rarely refused changes.
