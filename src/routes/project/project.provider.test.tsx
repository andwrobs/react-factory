import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { taskKeys } from "~/lib/tasks/tasks.queries";
import { getTaskService } from "~/services";
import { ProjectProvider } from "./project.provider";
import { useProjectActions, useProjectStore } from "./project.store";

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

test("a late archive for A refreshes A and preserves B's selection", async () => {
	const client = new QueryClient();
	let projectId = "A";
	let finish: (value: { archived: string[] }) => void = () => { throw new Error("Request was never initialized"); };
	const pending = new Promise<{ archived: string[] }>((resolve) => { finish = resolve; });
	const send = vi.spyOn(getTaskService(), "archive").mockReturnValue(pending);
	const invalidate = vi.spyOn(client, "invalidateQueries");
	function wrapper({ children }: { children: ReactNode }) {
		return <QueryClientProvider client={client}><ProjectProvider projectId={projectId}>{children}</ProjectProvider></QueryClientProvider>;
	}
	const { result, rerender } = renderHook(() => ({
		actions: useProjectActions(),
		selection: useProjectStore(state => state.selection.ids),
		status: useProjectStore(state => state.archive.request.status),
	}), { wrapper });
	const a = result.current.actions;
	act(() => {
		a.selection.replace(["task"]);
		a.archive.start(["task"]);
		a.archive.confirm();
	});
	rerender();
	expect(result.current.actions).toBe(a);
	expect(result.current.selection.has("task")).toBe(true);
	expect(send).toHaveBeenCalledTimes(1);
	projectId = "B";
	rerender();
	expect(result.current.actions).not.toBe(a);
	expect(result.current.selection.size).toBe(0);
	const initialStatus = result.current.status;
	act(() => result.current.actions.selection.replace(["task"]));
	await act(async () => {
		finish({ archived: ["task"] });
		await pending;
	});
	expect(invalidate.mock.calls).toEqual([[{ queryKey: taskKeys.project("A") }]]);
	expect(result.current.selection.has("task")).toBe(true);
	expect(result.current.status).toBe(initialStatus);
	client.clear();
});
