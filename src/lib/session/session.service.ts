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
