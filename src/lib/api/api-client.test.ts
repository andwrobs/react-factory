import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { getSessionService, getTaskService } from "~/services";
import { request } from "./api-client";
import { ApiError, classifyFailure } from "./api-error";

afterEach(() => vi.unstubAllGlobals());

test("services reject wrong-shaped JSON before Query can cache it", async () => {
	vi.stubGlobal("fetch", async () => Response.json({ unexpected: true }));
	const error = { kind: "invalid-response", status: 200 };
	await expect(getTaskService().list("a", "name")).rejects.toMatchObject(error);
	await expect(getSessionService().current()).rejects.toMatchObject(error);
	await expect(getTaskService().archive({ key: "key", taskIds: ["task"] })).rejects.toMatchObject(error);
});

test("only an empty-response contract accepts a bodyless success", async () => {
	vi.stubGlobal("fetch", async () => new Response(null, { status: 204 }));
	await expect(getSessionService().signOut()).resolves.toBeUndefined();
	await expect(getSessionService().current()).rejects.toMatchObject({ kind: "invalid-response" });
});

test("reading a cancelled response preserves the abort", async () => {
	const controller = new AbortController();
	const abort = new DOMException("Stopped", "AbortError");
	vi.stubGlobal("fetch", async () => ({
		ok: true, status: 200, json() { controller.abort(); throw abort; },
	}));
	await expect(request("/task", z.string(), { signal: controller.signal })).rejects.toBe(abort);
});

test("an unreadable success leaves the write uncertain", () => {
	expect(classifyFailure(new ApiError("invalid-response", 200))).toEqual({ status: "uncertain" });
	expect(classifyFailure(new ApiError("http", 409))).toEqual({ status: "failed", reason: "conflict" });
});
