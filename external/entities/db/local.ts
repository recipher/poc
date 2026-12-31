import type { LocalApp } from "@poc/db/local";
import { fgaWriterLink } from "@poc/fga";
import { drainTupleOutbox, fgaWriter } from "@poc/fga/server";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { entitiesTuples } from "../app/data/entities-tuples.server.ts";
import { e2eDatabase, fgaFile } from "../e2e/config.ts";
import { localFgaLink } from "../infra/fga-link.ts";
import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

const platform = fileURLToPath(new URL("../../..", import.meta.url));

const storeOf = (database: string) =>
  database === e2eDatabase
    ? (JSON.parse(readFileSync(fgaFile, "utf8")) as object)
    : localFgaLink(platform);

/**
 * Entities' database in the platform's shared `poc` container, for the
 * `db:*` scripts and the test harness: `entities`, owned by the `entities`
 * role, which Entities connects to as `entities_app`. `db:migrate`,
 * `db:seed` and e2e's rebuild drain its tuple outbox to the local OpenFGA at
 * once (ADR 0109). The test harness's templates never drain.
 */
export const entities: LocalApp = {
  app: "entities",
  migrations,
  seed,
  drain: (db, database) =>
    drainTupleOutbox(
      db,
      fgaWriter(() =>
        fgaWriterLink(
          { EntitiesFgaWriter: storeOf(database) },
          "EntitiesFgaWriter",
        ),
      ),
      entitiesTuples,
    ),
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    columns: {
      "legal_entities.country": "Country",
      "legal_entities.created_by": "Author",
      "legal_entities.updated_by": "Author",
      "pay_groups.frequency": "PayFrequency",
      "pay_groups.rule_kind": "PayDateRuleKind",
      "pay_groups.rule_weekday": "Weekday | null",
      "pay_groups.rule_weekday_placement": "WeekdayPlacement | null",
      "pay_groups.rule_month": "MonthPlacement | null",
      "pay_groups.created_by": "Author",
      "supplementary_cycles.frequency": "PayFrequency",
      "supplementary_cycles.rule_kind": "PayDateRuleKind",
      "supplementary_cycles.rule_weekday": "Weekday | null",
      "supplementary_cycles.rule_weekday_placement": "WeekdayPlacement | null",
      "supplementary_cycles.rule_month": "MonthPlacement | null",
      "supplementary_cycles.created_by": "Author",
      "supplementary_cycles.updated_by": "Author",
      "off_cycles.created_by": "Author",
      "off_cycles.updated_by": "Author",
      "pay_groups.updated_by": "Author",
      "payroll_providers.kind": "PayrollProviderKind",
      "payroll_providers.country": "Country",
      "payroll_providers.overseas_basis_kind": "OverseasBasisKind | null",
      "payroll_providers.overseas_basis_country": "Country | null",
      "payroll_providers.created_by": "Author",
      "payroll_providers.updated_by": "Author",
      "operations_teams.kind": "Generated<TeamKind>",
      "operations_teams.country": "Country",
      "operations_teams.created_by": "Author",
      "operations_teams.updated_by": "Author",
      "milestone_sets.frequency": "PayFrequency | null",
      "milestone_sets.kind": "MilestoneSetKind",
      "milestone_sets.created_by": "Author",
      "milestone_sets.updated_by": "Author",
      "milestone_set_versions.made_by": "Author",
      "milestones.side": "MilestoneSide",
      "milestones.role": "MilestoneRole | null",
      "working_week_copies.country": "Country",
      "working_week_copies.days": "IsoWeekday[]",
      "holiday_country_years.holidays":
        "ColumnType<SnapshotHoliday[], string, string>",
      "generations.made_by": "Author",
      "generations.outcomes": "ColumnType<GenerationOutcome[], string, never>",
      "bulk_generations.started_by": "Author",
      "bulk_generations.scope": 'BulkGenerationScope["kind"]',
      "bulk_generations.state": "Generated<BulkGenerationState>",
      "bulk_generation_cycles.outcome": "BulkCycleOutcome | null",
      "bulk_generation_cycles.refusal": "BulkRefusal | null",
      "schedules.state": "ScheduleState",
      "schedules.approved_by": "Author | null",
      "schedules.structure": "StoredStructure",
      "schedules.parties": "StoredParties",
      "schedules.working_weeks":
        "ColumnType<StoredWorkingWeeks, string, never>",
      "schedule_dates.side": "MilestoneSide",
      "closures.created_by": "Author",
      "worked_holidays.created_by": "Author",
      "account_copies.closures":
        "ColumnType<Closure[], string | undefined, string>",
      "account_copies.worked_holidays":
        "ColumnType<string[], string | undefined, string>",
    },
    imports: {
      Author: "@poc/db#Author",
      OverseasBasisKind: "../app/lib/overseas-basis.ts#OverseasBasisKind",
      Country: "@poc/ui/lib/countries#Country",
      PayFrequency: "../app/lib/pay-groups.ts#PayFrequency",
      PayDateRuleKind: "../app/lib/pay-groups.ts#PayDateRuleKind",
      Weekday: "../app/lib/pay-groups.ts#Weekday",
      WeekdayPlacement: "../app/lib/pay-groups.ts#WeekdayPlacement",
      MonthPlacement: "../app/lib/pay-groups.ts#MonthPlacement",
      PayrollProviderKind:
        "../app/lib/payroll-providers.ts#PayrollProviderKind",
      TeamKind: "../app/lib/operations-teams.ts#TeamKind",
      MilestoneSetKind: "../app/lib/milestone-sets.ts#MilestoneSetKind",
      MilestoneSide: "../app/lib/milestone-sets.ts#MilestoneSide",
      MilestoneRole: "../app/lib/milestone-sets.ts#MilestoneRole",
      IsoWeekday: "@poc/ui/lib/working-weeks#IsoWeekday",
      SnapshotHoliday: "@poc/events#SnapshotHoliday",
      Closure: "../app/lib/schedules/schedule.ts#Closure",
      GenerationOutcome:
        "../app/lib/schedules/generations.ts#GenerationOutcome",
      BulkGenerationScope:
        "../app/lib/schedules/bulk-generations.ts#BulkGenerationScope",
      BulkGenerationState:
        "../app/lib/schedules/bulk-generations.ts#BulkGenerationState",
      BulkCycleOutcome:
        "../app/lib/schedules/bulk-generations.ts#BulkCycleOutcome",
      BulkRefusal: "../app/lib/schedules/bulk-generations.ts#BulkRefusal",
      ScheduleState: "../app/lib/schedules/generations.ts#ScheduleState",
      StoredStructure: "../app/lib/schedules/generations.ts#StoredStructure",
      StoredParties: "../app/lib/schedules/generations.ts#StoredParties",
      StoredWorkingWeeks:
        "../app/lib/schedules/generations.ts#StoredWorkingWeeks",
    },
  },
};
