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
