import type { QueryClient } from "@tanstack/react-query";
import { classifyFailure } from "~/lib/api/api-error";
import { detailsOpen } from "~/lib/preferences/settings";
import { taskKeys } from "~/lib/tasks/tasks.queries";
import { matchesMedia, subscribeToMedia } from "~/lib/ui/media-query";
import { getTaskService } from "~/services";
import { createProjectStore, type ProjectDeps } from "../project.store";

const dockedLayout = "(min-width: 1100px)";

/** Every port the store needs, built from the real services, cache, settings and browser. */
function projectDeps(queryClient: QueryClient, projectId: string): ProjectDeps {
	return {
		newKey: () => crypto.randomUUID(),
		async sendArchive(intent) {
			try {
				const { archived } = await getTaskService().archive(intent);
				return { status: "done", archived };
			} catch (error) {
				return classifyFailure(error);
			} finally {
				await queryClient.invalidateQueries({ queryKey: taskKeys.project(projectId) });
			}
		},
		dockedOpen: detailsOpen,
		layout: {
			docked: () => matchesMedia(dockedLayout),
			onDockedChange: (listener) => subscribeToMedia(dockedLayout, listener),
		},
	};
}

/** Binds one project's ports while deferring store construction until mount. */
export function projectStoreInitializer(queryClient: QueryClient, projectId: string): () => ReturnType<typeof createProjectStore> {
	return () => createProjectStore(projectDeps(queryClient, projectId));
}
