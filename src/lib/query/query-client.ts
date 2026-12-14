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
