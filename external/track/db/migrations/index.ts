import type { Migrations } from "@poc/db";
import * as createCopies from "./2026122300_create_copies.ts";
import * as createHistory from "./2026122301_create_history.ts";
import * as addHistoryReason from "./2026122302_add_history_reason.ts";
import * as createPayRuns from "./2026122303_create_pay_runs.ts";
import * as createPayRunNotes from "./2026122304_create_pay_run_notes.ts";
import * as addHistoryRemovedKind from "./2026122336_add_history_removed_kind.ts";
import * as createPayRunVersions from "./2026122336_create_pay_run_versions.ts";

/** Track's migrations, by name, in the order they run. */
export const migrations: Migrations = {
  "2026122300_create_copies": createCopies,
  "2026122301_create_history": createHistory,
  "2026122302_add_history_reason": addHistoryReason,
  "2026122303_create_pay_runs": createPayRuns,
  "2026122304_create_pay_run_notes": createPayRunNotes,
  "2026122336_add_history_removed_kind": addHistoryRemovedKind,
  "2026122336_create_pay_run_versions": createPayRunVersions,
};
