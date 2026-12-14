import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { projectStoreInitializer } from "./lib/project-store-initializer";
import { ProjectFocus, ProjectStoreProvider } from "./project.store";

/**
 * The store's composition root. One store and one focus scope per project:
 * another project is another mount of everything inside.
 */
export function ProjectProvider({
	projectId,
	children,
}: {
	projectId: string;
	children: ReactNode;
}) {
	const initializeProjectStore = projectStoreInitializer(useQueryClient(), projectId);
	return (
		<ProjectStoreProvider key={projectId} create={initializeProjectStore}>
			<ProjectFocus.Provider>{children}</ProjectFocus.Provider>
		</ProjectStoreProvider>
	);
}
