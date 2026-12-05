/** The values `workers.status` may hold, as its check constraint lists them. */
export const workerStatuses = ["Active", "On leave", "Inactive"] as const;
export type WorkerStatus = (typeof workerStatuses)[number];
