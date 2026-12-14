import { useSuspenseQuery } from "@tanstack/react-query";
import { DetailsToggle } from "./lib/details/details-toggle";
import { useDetailsFocusReturn } from "./lib/details/use-details";
import { ProjectProvider } from "./project.provider";
import { projectTasksOptions } from "./project.queries";
import { useProjectSearch } from "./project.search";

function ProjectContent({ projectId }: { projectId: string }) {
	useDetailsFocusReturn();
	const { order } = useProjectSearch();
	// The loader put it in the cache, so `tasks` is never undefined.
	const { data: tasks } = useSuspenseQuery(projectTasksOptions(projectId, order));
	return (
		<>
			<title>{`Project ${projectId}`}</title>
			<h1>Tasks</h1>
			<DetailsToggle />
			<ul>
				{tasks.map((task) => (
					<li key={task.id}>{task.name}</li>
				))}
			</ul>
		</>
	);
}

export function ProjectPage({ params: { projectId } }: { params: { projectId: string } }) {
	return (
		<ProjectProvider projectId={projectId}>
			<ProjectContent projectId={projectId} />
		</ProjectProvider>
	);
}
