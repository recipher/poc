import { findPayRuns } from "./find-pay-runs.ts";
import { getPayRun } from "./get-pay-run.ts";

/** The Tools Track offers the Assistant and External agents, one file each beside this one. */
export const trackTools = [findPayRuns, getPayRun];
