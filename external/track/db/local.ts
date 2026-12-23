import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * Track's database in the platform's shared `poc` container, for the `db:*`
 * scripts and the test harness: `track`, owned by the `track` role, which
 * Track connects to as `track_app`.
 */
export const track: LocalApp = {
  app: "track",
  migrations,
  seed,
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    // Track's own records keep their Cycle kind, Milestone state and
    // Authors as the App types them.
    columns: {
      "pay_runs.cycle_kind": "CycleKind",
      "pay_run_milestones.state":
        "ColumnType<MilestoneState, MilestoneState | undefined, MilestoneState>",
      "pay_run_milestones.completed_by": "Author | null",
      "pay_run_notes.author": "Author",
      "pay_run_versions.milestones":
        "ColumnType<VersionMilestone[], string, never>",
    },
    imports: {
      Author: "@poc/db#Author",
      CycleKind: "../app/lib/pay-runs.ts#CycleKind",
      MilestoneState: "../app/lib/pay-runs.ts#MilestoneState",
      VersionMilestone: "../app/lib/pay-runs.ts#VersionMilestone",
    },
  },
};
