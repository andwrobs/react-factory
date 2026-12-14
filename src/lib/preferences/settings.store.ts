import { z } from "zod";
import { create } from "zustand";
import { createJSONStorage, devtools, persist } from "zustand/middleware";
import { onStoredChange, onViewerChange, viewerStorage } from "./viewer-storage";

const taskViewSchema = z.enum(["list", "board"]);
const settingsSchema = z.object({
	taskView: taskViewSchema.catch("list"),
	detailsOpen: z.boolean().catch(false),
});
const legacySettings = z.object({ view: z.unknown().optional(), detailsOpen: z.unknown().optional() });

export type TaskView = z.infer<typeof taskViewSchema>;
export type SettingsState = z.infer<typeof settingsSchema>;

export type SettingsActions = {
	actions: {
		setTaskView(view: TaskView): void;
		setDetailsOpen(open: boolean): void;
	};
};

export const initialState: SettingsState = { taskView: "list", detailsOpen: false };

const storageName = "app:settings";

/** Private to this folder: everything else imports `./settings`. */
export const useSettingsStore = create<SettingsState & SettingsActions>()(
	devtools(
		persist(
			(set) => ({
				...initialState,
				actions: {
					setTaskView: (taskView) => set({ taskView }, false, "setTaskView"),
					setDetailsOpen: (detailsOpen) =>
						set({ detailsOpen }, false, "setDetailsOpen"),
				},
			}),
			{
				name: storageName,
				storage: createJSONStorage(() => viewerStorage),
				// Loaded below, once the viewer is known.
				skipHydration: true,
				// Only what is named here survives a reload.
				partialize: ({ taskView, detailsOpen }) => ({ taskView, detailsOpen }),
				// Bump when the stored shape changes, and bring old values forward.
				version: 2,
				migrate: (persisted, version) => {
					const legacy = legacySettings.safeParse(persisted);
					if (version < 2 && legacy.success) {
						return settingsSchema.parse({ ...legacy.data, taskView: legacy.data.view });
					}
					return settingsSchema.catch(initialState).parse(persisted);
				},
				merge: (persisted, current) => ({
					...current,
					...settingsSchema.catch(initialState).parse(persisted),
				}),
			},
		),
		{ name: storageName, enabled: import.meta.env.DEV },
	),
);

const load = () => void useSettingsStore.persist.rehydrate();
onViewerChange(load);
// Another tab changed a setting: show it here too.
onStoredChange(storageName, load);
