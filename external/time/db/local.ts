import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { migrations } from "./migrations/index.ts";
import { localSeed } from "./seed.ts";

/**
 * Time's database in the platform's shared `poc` container, for the `db:*`
 * scripts and the test harness: `time`, owned by the `time` role, which
 * Time connects to as `time_app`.
 */
export const time: LocalApp = {
  app: "time",
  migrations,
  seed: localSeed,
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    // Worker and Account decide a Copy's values, and their Events carry
    // only Countries they know. A Country-year holds Holidays' snapshot list,
    // and a Working week Entities' ISO weekdays.
    // Time's own records keep their Family, backdating, state and Authors as the
    // App types them.
    columns: {
      "worker_copies.country": "Country",
      "account_copies.country": "Country",
      "account_copies.closures":
        "ColumnType<Closure[], string | undefined, string>",
      "account_copies.worked_holidays":
        "ColumnType<string[], string | undefined, string>",
      "legal_entity_copies.closures":
        "ColumnType<Closure[], string | undefined, string>",
      "legal_entity_copies.worked_holidays":
        "ColumnType<string[], string | undefined, string>",
      "holiday_country_years.holidays":
        "ColumnType<SnapshotHoliday[], string, string>",
      "types.family": "Family",
      "types.created_by": "Author",
      "types.updated_by": "Author",
      "policies.country": "Country | null",
      "policies.created_by": "Author",
      "policies.updated_by": "Author",
      "policies.holidays": "HolidaysKind | null",
      "policies.timesheet": "TimesheetState | null",
      "policy_types.backdating": "BackdatingKind | null",
      "policy_types.day_count": "StoredDayCount | null",
      "policy_types.rest_day": "IsoWeekday | null",
      "carry_overs.day_count": "StoredDayCount | null",
      "carry_overs.rest_day": "IsoWeekday | null",
      "policy_types.accrual": "Accrual | null",
      "policy_types.waiting_period_unit": "WaitingPeriodUnit | null",
      "policy_types.waiting_period_variant": "WaitingPeriodVariant | null",
      "carry_overs.unit": "Generated<LeaveYearUnit>",
      "carry_over_protected_days.unit": "Generated<LeaveYearUnit>",
      "carry_over_tier_parts.unit": "Generated<LeaveYearUnit>",
      "carry_overs.waiting_period_unit": "WaitingPeriodUnit | null",
      "carry_overs.waiting_period_variant": "WaitingPeriodVariant | null",
      "policy_types.steps_count_from": "StepsCountFrom | null",
      "carry_overs.steps_count_from": "StepsCountFrom | null",
      "carry_overs.whole_rule":
        "ColumnType<CarryOverRule | null, string | null, string | null>",
      "policy_types.unit": "Unit | null",
      "policy_types.occasion_gives": "OccasionGives | null",
      "policy_types.occasion_deadline_by": "DeadlineKind | null",
      "policy_types.occasion_deadline_unit": "WindowCloseUnit | null",
      "policy_type_cases.unit": "OccasionUnit",
      "policy_type_cases.deadline_by": "DeadlineKind | null",
      "policy_type_cases.deadline_unit": "WindowCloseUnit | null",
      "policy_types.rolling_length_unit": "RollingLengthUnit | null",
      "policy_types.rolling_runs": "RollingRuns | null",
      "policy_types.window_closes_unit": "WindowCloseUnit | null",
      "arrivals.kind": "ArrivalKind",
      "arrivals.created_by": "Author",
      "arrivals.updated_by": "Author",
      "arrival_types.unit": "ArrivalUnit",
      "occasions.unit": "OccasionUnit",
      "occasions.deadline_by": "DeadlineKind | null",
      "occasions.deadline_unit": "WindowCloseUnit | null",
      "occasions.created_by": "Author",
      "occasions.updated_by": "Author",
      "occasion_adjustments.unit": "OccasionUnit",
      "occasion_adjustments.made_by": "Author",
      "rolling_adjustments.unit": "LeaveYearUnit",
      "rolling_adjustments.made_by": "Author",
      "arrival_types.window_closes_unit": "WindowCloseUnit",
      "arrival_adjustments.unit": "Generated<DayUnit>",
      "arrival_adjustments.made_by": "Author",
      "carry_over_extensions.made_by": "Author",
      "carry_over_extensions.tier": "TierNumber | null",
      "carry_over_tier_parts.tier": "TierNumber",
      "policy_type_tiers.tier": "TierNumber",
      "policy_type_scheduling_rules.kind": "SchedulingRuleKind",
      "policy_type_scheduling_rules.length_unit": "SchedulingRuleUnit",
      "time_off.state": "TimeOffState",
      "time_off.created_by": "Author",
      "time_off.updated_by": "Author",
      "adjustments.unit": "Generated<LeaveYearUnit>",
      "adjustments.made_by": "Author",
      "timesheet_days.stretches":
        "ColumnType<Stretch[], string | undefined, string>",
      "timesheet_days.created_by": "Author",
      "timesheet_days.updated_by": "Author",
      "working_patterns.created_by": "Author",
      "working_patterns.updated_by": "Author",
      "working_week_copies.days":
        "ColumnType<IsoWeekday[], number[], number[]>",
    },
    imports: {
      Author: "@poc/db#Author",
      ArrivalKind: "../app/lib/arrivals.ts#ArrivalKind",
      ArrivalUnit: "../app/lib/policies.ts#ArrivalUnit",
      Unit: "../app/lib/policies.ts#Unit",
      SchedulingRuleKind: "../app/lib/scheduling.ts#SchedulingRuleKind",
      SchedulingRuleUnit: "../app/lib/scheduling.ts#SchedulingRuleUnit",
      OccasionGives: "../app/lib/policies.ts#OccasionGives",
      OccasionUnit: "../app/lib/policies.ts#OccasionUnit",
      DeadlineKind: "../app/lib/deadlines.ts#DeadlineKind",
      RollingLengthUnit: "../app/lib/rolling-setting.ts#RollingLengthUnit",
      RollingRuns: "../app/lib/rolling-setting.ts#RollingRuns",
      BackdatingKind: "../app/lib/policies.ts#BackdatingKind",
      DayUnit: "../app/lib/policies.ts#DayUnit",
      LeaveYearUnit: "../app/lib/policies.ts#LeaveYearUnit",
      Accrual: "../app/lib/policies.ts#Accrual",
      WaitingPeriodUnit: "../app/lib/policies.ts#WaitingPeriodUnit",
      WaitingPeriodVariant: "../app/lib/policies.ts#WaitingPeriodVariant",
      WindowCloseUnit: "../app/lib/policies.ts#WindowCloseUnit",
      Family: "../app/lib/policies.ts#Family",
      HolidaysKind: "../app/lib/policies.ts#HolidaysKind",
      TimesheetState: "../app/lib/policies.ts#TimesheetState",
      TierNumber: "../app/lib/policies.ts#TierNumber",
      CarryOverRule: "../app/lib/policies.ts#CarryOverRule",
      StepsCountFrom: "../app/lib/steps.ts#StepsCountFrom",
      StoredDayCount: "../app/lib/day-counts.ts#StoredDayCount",
      IsoWeekday: "../app/lib/days.ts#IsoWeekday",
      Closure: "@poc/events#Closure",
      Country: "@poc/ui/lib/countries#Country",
      SnapshotHoliday: "@poc/events#SnapshotHoliday",
      TimeOffState: "../app/lib/time-off.ts#TimeOffState",
      Stretch: "../app/lib/timesheet.ts#Stretch",
    },
  },
};
