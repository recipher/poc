import type { Migrations } from "@poc/db";
import * as createLegalEntities from "./2026121000_create_legal_entities.ts";
import * as createAccountCopies from "./2026121001_create_account_copies.ts";
import * as createHistory from "./2026121002_create_history.ts";
import * as createOutbox from "./2026121003_create_outbox.ts";
import * as createPayGroups from "./2026121004_create_pay_groups.ts";
import * as backfillPayGroups from "./2026121005_backfill_pay_groups.ts";
import * as createPayrollProviders from "./2026121006_create_payroll_providers.ts";
import * as addLegalEntityPayrollProvider from "./2026121007_add_legal_entity_payroll_provider.ts";
import * as backfillLegalEntityPayrollProviders from "./2026121008_backfill_legal_entity_payroll_providers.ts";
import * as addPayGroupPayrollProvider from "./2026121009_add_pay_group_payroll_provider.ts";
import * as requireLegalEntityPayrollProvider from "./2026121010_require_legal_entity_payroll_provider.ts";
import * as createMilestoneSets from "./2026121011_create_milestone_sets.ts";
import * as seedDefaultMilestoneSets from "./2026121012_seed_default_milestone_sets.ts";
import * as addPayGroupMilestoneSet from "./2026121013_add_pay_group_milestone_set.ts";
import * as addHistoryReason from "./2026121014_add_history_reason.ts";
import * as createWorkingWeeks from "./2026121015_create_working_weeks.ts";
import * as seedWorkingWeeks from "./2026121016_seed_working_weeks.ts";
import * as addRegion from "./2026121017_add_region.ts";
import * as createHolidayCountryYears from "./2026121018_create_holiday_country_years.ts";
import * as createSchedules from "./2026121019_create_schedules.ts";
import * as createOperationsTeams from "./2026121201_create_operations_teams.ts";
import * as addMilestoneOperationsTeam from "./2026121202_add_milestone_operations_team.ts";
import * as addLegalEntityOperationsTeam from "./2026121203_add_legal_entity_operations_team.ts";
import * as createListCache from "./2026121204_create_list_cache.ts";
import * as createClosures from "./2026121205_create_closures.ts";
import * as createWorkedHolidays from "./2026121206_create_worked_holidays.ts";
import * as addAccountCopyDays from "./2026121210_add_account_copy_days.ts";
import * as createWorkerCopies from "./2026121211_create_worker_copies.ts";
import * as widenPayFrequencies from "./2026121220_widen_pay_frequencies.ts";
import * as allowOffCycleMilestoneSets from "./2026121221_allow_off_cycle_milestone_sets.ts";
import * as seedMoreDefaultMilestoneSets from "./2026121222_seed_more_default_milestone_sets.ts";
import * as seedOffCycleMilestoneSets from "./2026121223_seed_off_cycle_milestone_sets.ts";
import * as createSupplementaryCycles from "./2026121224_create_supplementary_cycles.ts";
import * as addScheduleSupplementaryCycles from "./2026121225_add_schedule_supplementary_cycles.ts";
import * as createOffCycles from "./2026121226_create_off_cycles.ts";
import * as addScheduleOffCycles from "./2026121227_add_schedule_off_cycles.ts";
import * as createOperationsTeamMembers from "./2026122800_create_operations_team_members.ts";
import * as createPayrollProviderMembers from "./2026122801_create_payroll_provider_members.ts";
import * as addPayrollProviderOverseasBasis from "./2026122802_add_payroll_provider_overseas_basis.ts";
import * as createWorkingWeekCopies from "./2026122803_create_working_week_copies.ts";
import * as dropWorkingWeeks from "./2026122901_drop_working_weeks.ts";
import * as addOperationsTeamKind from "./2026122902_add_operations_team_kind.ts";
import * as enqueueOperationsTeamCoverage from "./2026122903_enqueue_operations_team_coverage.ts";
import * as createBulkGenerations from "./2026123100_create_bulk_generations.ts";

/**
 * Entities' migrations, by their timestamp-prefixed names, run in order on
 * every deploy (ADR 0012). Each stays backwards-compatible with the code one
 * deploy behind: expand now, contract in a later deploy. Never edit one
 * that's applied: add another, then `npm run db:types`.
 */
export const migrations: Migrations = {
  "2026121000_create_legal_entities": createLegalEntities,
  "2026121001_create_account_copies": createAccountCopies,
  "2026121002_create_history": createHistory,
  "2026121003_create_outbox": createOutbox,
  "2026121004_create_pay_groups": createPayGroups,
  "2026121005_backfill_pay_groups": backfillPayGroups,
  "2026121006_create_payroll_providers": createPayrollProviders,
  "2026121007_add_legal_entity_payroll_provider": addLegalEntityPayrollProvider,
  "2026121008_backfill_legal_entity_payroll_providers":
    backfillLegalEntityPayrollProviders,
  "2026121009_add_pay_group_payroll_provider": addPayGroupPayrollProvider,
  "2026121010_require_legal_entity_payroll_provider":
    requireLegalEntityPayrollProvider,
  "2026121011_create_milestone_sets": createMilestoneSets,
  "2026121012_seed_default_milestone_sets": seedDefaultMilestoneSets,
  "2026121013_add_pay_group_milestone_set": addPayGroupMilestoneSet,
  "2026121014_add_history_reason": addHistoryReason,
  "2026121015_create_working_weeks": createWorkingWeeks,
  "2026121016_seed_working_weeks": seedWorkingWeeks,
  "2026121017_add_region": addRegion,
  "2026121018_create_holiday_country_years": createHolidayCountryYears,
  "2026121019_create_schedules": createSchedules,
  "2026121201_create_operations_teams": createOperationsTeams,
  "2026121202_add_milestone_operations_team": addMilestoneOperationsTeam,
  "2026121203_add_legal_entity_operations_team": addLegalEntityOperationsTeam,
  "2026121204_create_list_cache": createListCache,
  "2026121205_create_closures": createClosures,
  "2026121206_create_worked_holidays": createWorkedHolidays,
  "2026121210_add_account_copy_days": addAccountCopyDays,
  "2026121211_create_worker_copies": createWorkerCopies,
  "2026121220_widen_pay_frequencies": widenPayFrequencies,
  "2026121221_allow_off_cycle_milestone_sets": allowOffCycleMilestoneSets,
  "2026121222_seed_more_default_milestone_sets": seedMoreDefaultMilestoneSets,
  "2026121223_seed_off_cycle_milestone_sets": seedOffCycleMilestoneSets,
  "2026121224_create_supplementary_cycles": createSupplementaryCycles,
  "2026121225_add_schedule_supplementary_cycles":
    addScheduleSupplementaryCycles,
  "2026121226_create_off_cycles": createOffCycles,
  "2026121227_add_schedule_off_cycles": addScheduleOffCycles,
  "2026122800_create_operations_team_members": createOperationsTeamMembers,
  "2026122801_create_payroll_provider_members": createPayrollProviderMembers,
  "2026122802_add_payroll_provider_overseas_basis":
    addPayrollProviderOverseasBasis,
  "2026122803_create_working_week_copies": createWorkingWeekCopies,
  "2026122901_drop_working_weeks": dropWorkingWeeks,
  "2026122902_add_operations_team_kind": addOperationsTeamKind,
  "2026122903_enqueue_operations_team_coverage": enqueueOperationsTeamCoverage,
  "2026123100_create_bulk_generations": createBulkGenerations,
};
