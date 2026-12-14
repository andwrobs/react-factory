# Session

Part of the [app reference](README.md). Who is signed in, how pages are guarded,
what happens when a session ends, and how browser storage is kept apart per person.
The code is the Data Mode app.

## The session is server data

The server holds who is signed in, so Query owns it. There is no session store.

```ts
// src/lib/session/session.service.ts
import { z } from "zod";
import type { ApiClient } from "~/lib/api/api-client";

const sessionSchema = z.object({ viewerId: z.string(), name: z.string() });
export type Session = z.infer<typeof sessionSchema>;

/** Session operations available to guards and account actions. */
export type SessionService = {
	current(signal?: AbortSignal): Promise<Session>;
	signIn(credentials: { email: string; password: string }): Promise<Session>;
	signOut(): Promise<void>;
};

/** Binds session operations to the shared HTTP boundary. */
export function createSessionService({ request }: ApiClient): SessionService {
	return {
		current: (signal) => request("/api/session", sessionSchema, { signal }),
		signIn: (credentials) =>
			request("/api/session", sessionSchema, {
				method: "POST",
				body: JSON.stringify(credentials),
			}),
		signOut: () => request("/api/session", z.void(), { method: "DELETE" }),
	};
}
```

```ts
// src/lib/session/session.queries.ts
import { queryOptions } from "@tanstack/react-query";
import { getSessionService } from "~/services";

/** Who is signed in. Server data like any other, so Query owns it. */
export function sessionOptions() {
	return queryOptions({
		queryKey: ["session"],
		queryFn: ({ signal }) => getSessionService().current(signal),
		staleTime: 5 * 60_000,
	});
}
```

```ts
// src/lib/session/session.ts
import type { QueryClient } from "@tanstack/react-query";
import { setViewer } from "~/lib/preferences/viewer-storage";
import { getSessionService } from "~/services";
import { sessionOptions } from "./session.queries";
import { announceSignOut, goToSignIn } from "./sign-in-redirect";

/** The session, loading it once. Tells browser storage whose it is. */
export async function requireSession(queryClient: QueryClient) {
	const session = await queryClient.ensureQueryData(sessionOptions());
	setViewer(session.viewerId);
	return session;
}

export async function signOut() {
	await getSessionService().signOut();
	announceSignOut();
	goToSignIn();
}
```

Under the shell, `useSuspenseQuery(sessionOptions())` always has it, because the
guard loaded it. The session travels in an `HttpOnly` cookie; nothing in the app
stores a token.

## Guarding pages

One guard on the shell route calls `requireSession()` before any page beneath it
loads ([routing](routing.md#the-session-guard)). It loads the session and tells
browser storage whose it is. Pages don't check the session, and loaders don't
catch 401s.

In Framework Mode the [shell module](../framework/src/routes/app-shell/app-shell.route.ts)
calls `requireSession` from `clientMiddleware`. Server loaders would read the
request's cookie instead; `requireSession` is browser-only. The API enforces
authorization in either mode.

## A session that ends

Leaving for the sign-in page is always a page load.

```ts
// src/lib/session/sign-in-redirect.ts
// Leaving for the sign-in page is a page load, never a client navigation: it
// drops every store, the Query cache and every request in flight at once, so
// nothing has to remember to reset itself.

const channel =
	typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("session");

/** Only a path on this site: never a full URL someone put in the query string. */
export function safeReturnTo(value: string | null): string {
	if (!value?.startsWith("/") || value.startsWith("//")) {
		return "/";
	}
	try {
		const destination = new URL(value, window.location.origin);
		if (destination.origin !== window.location.origin) {
			return "/";
		}
		// Return the validated input so normalization cannot turn a pathname into an authority.
		return value;
	} catch {
		return "/";
	}
}

export function goToSignIn(returnTo?: string) {
	const search = returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : "";
	window.location.assign(`/sign-in${search}`);
}

/** A request came back 401: the session ended somewhere else. Come back here after. */
export function sessionExpired() {
	goToSignIn(window.location.pathname + window.location.search);
}

/** Tells this browser's other tabs, which leave too. */
export function announceSignOut() {
	channel?.postMessage("signed-out");
}

channel?.addEventListener("message", () => goToSignIn());
```

A page load drops every store, the Query cache and every request in flight at
once. Resetting each store instead is only as complete as the last store someone
wired up, and a miss shows one person's data to the next.

Every way a session ends calls `goToSignIn`:

| How | Handled by |
| --- | --- |
| The user signs out | `signOut()`: tells the server, tells the other tabs, leaves |
| Sign-in returns 401 | The factory marks this as a credential refusal. The form shows the error and stays open. |
| A protected request comes back 401 | The Query client's error handler calls `sessionExpired()`, which leaves and remembers where to come back to |
| Another tab signed out | The broadcast channel's listener leaves |

Signing in is a page load too, so the app starts clean for whoever signed in:

```tsx
// src/routes/sign-in/sign-in.page.tsx
import { useSignIn } from "./lib/use-sign-in";

/** Renders the sign-in form and its submission state. */
export function SignInPage() {
	const { submit, isPending, isError } = useSignIn();
	return (
		<main>
			<title>Sign in</title>
			<h1>Sign in</h1>
			<form action={submit}>
				<label>
					Email <input autoComplete="username" name="email" required type="email" />
				</label>
				<label>
					Password{" "}
					<input autoComplete="current-password" name="password" required type="password" />
				</label>
				<button disabled={isPending} type="submit">
					Sign in
				</button>
				{isError ? <p role="alert">That didn't work. Check both and try again.</p> : null}
			</form>
		</main>
	);
}
```

The feature hook owns form submission and navigation:

```ts
// src/routes/sign-in/lib/use-sign-in.ts
import { mutationOptions, useMutation } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { safeReturnTo } from "~/lib/session/sign-in-redirect";
import { getSessionService } from "~/services";

export function signInOptions(
	signIn: ReturnType<typeof getSessionService>["signIn"],
	returnTo: string | null,
	navigate: (path: string) => void,
) {
	return mutationOptions({
		mutationFn: signIn,
		meta: { handlesUnauthorized: true },
		onSuccess: () => navigate(safeReturnTo(returnTo)),
	});
}

/** Owns sign-in submission and the return navigation. */
export function useSignIn() {
	const [search] = useSearchParams();
	const signIn = useMutation(
		signInOptions(getSessionService().signIn, search.get("returnTo"), (path) =>
			window.location.assign(path),
		),
	);
	function submit(form: FormData) {
		signIn.mutate({
			email: String(form.get("email")),
			password: String(form.get("password")),
		});
	}
	return { submit, isPending: signIn.isPending, isError: signIn.isError };
}
```

`safeReturnTo` accepts only a path on the current origin, so a crafted link can't
send someone to another site after sign-in.

## What the browser remembers, per person

Everything persisted goes through [one storage adapter](state/app-state-and-persistence.md#one-persistence-path),
and every key it writes ends in the viewer's id.

```mermaid
sequenceDiagram
    participant guard as Session guard
    participant adapter as Viewer storage adapter
    participant store as Persisted store
    participant storage as Browser storage
    guard->>adapter: setViewer(viewer.id)
    adapter->>store: Notify viewer is known
    store->>adapter: Rehydrate through persist
    adapter->>storage: Read store key with viewer ID
    storage-->>adapter: This viewer's saved values, if present
    adapter-->>store: Restore persisted fields
```

The guard calls `setViewer` once per page load; until then reads are empty and
writes are dropped, so nothing is read or written under the wrong person. Signing
out keeps a person's settings under their id. Without this, the second person on a
shared browser inherits the first one's view, recent items and expanded folders.

## What the server allows

The interface hides what the viewer can't do; the server refuses it. Render
controls from a capabilities query, and treat a loading or failed answer as
"nothing privileged".

## Secrets

A typed secret (an API key, a recovery code) stays out of rendered state, the URL,
storage, the Query cache and mutation variables. Hold it in a ref in the form's
feature hook, read it inside `mutationFn`, and clear it on success, cancel and
leaving.
