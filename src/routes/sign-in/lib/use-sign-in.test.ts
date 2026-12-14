import { MutationObserver } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { ApiError } from "~/lib/api/api-error";
import { createQueryClient } from "~/lib/query/query-client";
import * as redirects from "~/lib/session/sign-in-redirect";
import { signInOptions } from "./use-sign-in";

afterEach(() => vi.restoreAllMocks());

test("only a protected 401 expires the session", async () => {
	const expired = vi
		.spyOn(redirects, "sessionExpired")
		.mockImplementation(() => {});
	const navigate = vi.fn();
	const client = createQueryClient();
	const refuse = async () => {
		throw new ApiError("http", 401);
	};
	const signIn = new MutationObserver(
		client,
		signInOptions(refuse, "/projects", navigate),
	);
	await expect(
		signIn.mutate({ email: "reader@example.com", password: "wrong" }),
	).rejects.toMatchObject({ status: 401 });
	expect(expired).not.toHaveBeenCalled();
	expect(navigate).not.toHaveBeenCalled();
	const protectedWrite = new MutationObserver(client, { mutationFn: refuse });
	await expect(protectedWrite.mutate()).rejects.toMatchObject({ status: 401 });
	expect(expired).toHaveBeenCalledOnce();
});

test.each([
	["/projects", "/projects"],
	["//outside.test", "/"],
])("sign-in validates %s before navigating", async (path, expected) => {
	const navigate = vi.fn();
	const signIn = new MutationObserver(
		createQueryClient(),
		signInOptions(async () => ({ viewerId: "1", name: "Reader" }), path, navigate),
	);
	await signIn.mutate({ email: "reader@example.com", password: "correct" });
	expect(navigate).toHaveBeenCalledWith(expected);
});
