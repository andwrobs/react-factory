import { z } from "zod";

/** The server representation shared by list and mutation responses. */
export const taskSchema = z.object({ id: z.string(), name: z.string(), starred: z.boolean() });
export const taskListSchema = z.array(taskSchema);
export const archiveReplySchema = z.object({ archived: z.array(z.string()) });
export type Task = z.infer<typeof taskSchema>;
export type TaskOrder = "name" | "due";
