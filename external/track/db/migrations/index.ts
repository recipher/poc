import type { Migrations } from "@poc/db";
import * as createCopies from "./2026122300_create_copies.ts";
import * as createHistory from "./2026122301_create_history.ts";
import * as addHistoryReason from "./2026122302_add_history_reason.ts";
import * as createPayRuns from "./2026122303_create_pay_runs.ts";
import * as createPayRunNotes from "./2026122304_create_pay_run_notes.ts";
import * as createCycleCopies from "./2026122305_1137_create_cycle_copies.ts";
import * as addHistoryRemovedKind from "./2026122306_1136_add_history_removed_kind.ts";
import * as createPayRunVersions from "./2026122306_1136_create_pay_run_versions.ts";
import * as createOperationsTeamAndPayrollProviderCopies from "./2026122339_create_operations_team_and_payroll_provider_copies.ts";
import * as createListCache from "./2026122340_1138_create_list_cache.ts";
import * as createWorkerCopies from "./2026122341_1138_create_worker_copies.ts";
import * as createOutbox from "./2026122341_1141_create_outbox.ts";
import * as addAccountCopiesEmails from "./2026122342_1138_add_account_copies_emails.ts";
import * as makePayRunNotesAddOnly from "./2026122400_1145_make_pay_run_notes_add_only.ts";
import * as addPayRunMilestoneParties from "./2026123100_1616_add_pay_run_milestone_parties.ts";

/** Track's migrations, by name, in the order they run. */
export const migrations: Migrations = {
  "2026122300_create_copies": createCopies,
  "2026122301_create_history": createHistory,
  "2026122302_add_history_reason": addHistoryReason,
  "2026122303_create_pay_runs": createPayRuns,
  "2026122304_create_pay_run_notes": createPayRunNotes,
  "2026122305_1137_create_cycle_copies": createCycleCopies,
  "2026122306_1136_add_history_removed_kind": addHistoryRemovedKind,
  "2026122306_1136_create_pay_run_versions": createPayRunVersions,
  "2026122339_create_operations_team_and_payroll_provider_copies":
    createOperationsTeamAndPayrollProviderCopies,
  "2026122340_1138_create_list_cache": createListCache,
  "2026122341_1138_create_worker_copies": createWorkerCopies,
  "2026122341_1141_create_outbox": createOutbox,
  "2026122342_1138_add_account_copies_emails": addAccountCopiesEmails,
  "2026122400_1145_make_pay_run_notes_add_only": makePayRunNotesAddOnly,
  "2026123100_1616_add_pay_run_milestone_parties": addPayRunMilestoneParties,
};
