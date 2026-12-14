import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";
import type { Task } from "./tasks";
import { renameTaskOptions, starTaskOptions } from "./tasks.mutations";
import { taskKeys } from "./tasks.queries";

test("a detached rename still refreshes only its original project", async () => {
	const client = new QueryClient();
	const original = taskKeys.list("a", "name");
	const current = taskKeys.list("b", "name");
	client.setQueryData(original, []);
	client.setQueryData(current, []);
	let finish: (task: Task) => void = () => {
		throw new Error("Write hasn't started");
	};
	const rename = vi.fn(
		() =>
			new Promise<Task>((resolve) => {
				finish = resolve;
			}),
	);
	const observer = new MutationObserver(
		client,
		renameTaskOptions(client, "a", rename),
	);
	const write = observer.mutate({ taskId: "1", name: "New" });
	await vi.waitFor(() => expect(rename).toHaveBeenCalledOnce());
	observer.reset();
	finish({ id: "1", name: "New", starred: false });
	await write;
	expect(client.getQueryState(original)?.isInvalidated).toBe(true);
	expect(client.getQueryState(current)?.isInvalidated).toBe(false);
	expect(observer.getCurrentResult().status).toBe("idle");
});

test("a refused star restores the previous list and invalidates the project", async () => {
	const client = new QueryClient();
	const key = taskKeys.list("a", "name");
	const task = { id: "1", name: "Review", starred: false };
	client.setQueryData(key, [task]);
	const star = async () => {
		expect(client.getQueryData(key)).toEqual([{ ...task, starred: true }]);
		throw new Error("refused");
	};
	const observer = new MutationObserver(client, starTaskOptions(client, "a", "name", star));
	await expect(observer.mutate({ taskId: task.id, starred: true })).rejects.toThrow("refused");
	expect(client.getQueryData(key)).toEqual([task]);
	expect(client.getQueryState(key)?.isInvalidated).toBe(true);
});
