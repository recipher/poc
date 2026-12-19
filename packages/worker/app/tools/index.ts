import { findWorkers } from "./find-workers.ts";
import { getWorker } from "./get-worker.ts";

/** The Tools Worker offers the Assistant, one file each beside this one. */
export const workerTools = [findWorkers, getWorker];
