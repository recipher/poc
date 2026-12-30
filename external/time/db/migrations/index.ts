import type { Migrations } from "@poc/db";
import * as createWorkerCopies from "./2026121300_create_worker_copies.ts";
import * as createAccountCopies from "./2026121301_create_account_copies.ts";
import * as createListCache from "./2026121302_create_list_cache.ts";
import * as createLegalEntityAndPayGroupCopies from "./2026121303_create_legal_entity_and_pay_group_copies.ts";
import * as createHolidayCountryYears from "./2026121304_create_holiday_country_years.ts";
import * as indexWorkerCopiesByEmail from "./2026121310_index_worker_copies_by_email.ts";
import * as createHistory from "./2026121500_create_history.ts";
import * as addHistoryReason from "./2026121501_add_history_reason.ts";
import * as createTypesAndPolicies from "./2026121502_create_types_and_policies.ts";
import * as seedDefaultPolicy from "./2026121503_seed_default_policy.ts";
import * as createOutbox from "./2026121700_create_outbox.ts";
import * as createTimeOff from "./2026121900_create_time_off.ts";
import * as createAdjustments from "./2026122200_create_adjustments.ts";
import * as addTimeOffCountedTo from "./2026122300_add_time_off_counted_to.ts";
import * as addWorkerCopiesLeavingDate from "./2026122900_add_worker_copies_leaving_date.ts";
import * as createWorkingWeekCopies from "./2026123100_create_working_week_copies.ts";
import * as addPolicyTypesCarryOver from "./2026123101_add_policy_types_carry_over.ts";
import * as createCarryOvers from "./2026123102_create_carry_overs.ts";
import * as letCarryOversCarryNothing from "./2026123103_let_carry_overs_carry_nothing.ts";
import * as addPoliciesHolidays from "./2026123104_add_policies_holidays.ts";
import * as addCarryOversFloatingHolidays from "./2026123105_add_carry_overs_floating_holidays.ts";
import * as addPoliciesTimesheet from "./2026123106_add_policies_timesheet.ts";
import * as createTimesheetDays from "./2026123107_create_timesheet_days.ts";
import * as addTimesheetDaysChanged from "./2026123108_add_timesheet_days_changed.ts";
import * as createTimesheetReminders from "./2026123110_create_timesheet_reminders.ts";
import * as addLegalEntityCopiesDates from "./2026123111_add_legal_entity_copies_dates.ts";
import * as createPolicyTypeProtectors from "./2026123120_create_policy_type_protectors.ts";
import * as addPolicyTypesPerArrival from "./2026123121_add_policy_types_per_arrival.ts";
import * as createArrivals from "./2026123122_create_arrivals.ts";
import * as createCarryOverProtectedDays from "./2026123125_create_carry_over_protected_days.ts";
import * as createArrivalAdjustments from "./2026123126_create_arrival_adjustments.ts";
import * as letCarryOversLoseProtectedDays from "./2026123127_let_carry_overs_lose_protected_days.ts";
import * as addTimeOffDaysMinutes from "./2026123130_add_time_off_days_minutes.ts";
import * as backfillTimeOffDaysMinutes from "./2026123131_backfill_time_off_days_minutes.ts";
import * as addPoliciesStandardDay from "./2026123140_add_policies_standard_day.ts";
import * as createWorkingPatterns from "./2026123150_create_working_patterns.ts";
import * as addPolicyTypesUnit from "./2026123160_add_policy_types_unit.ts";
import * as copyPolicyTypesArrivalUnit from "./2026123161_copy_policy_types_arrival_unit.ts";
import * as addAmountsInMinutes from "./2026123175_add_amounts_in_minutes.ts";
import * as addPoliciesProRating from "./2026123180_add_policies_pro_rating.ts";
import * as letInheritedUnitsHoldMinutes from "./2026123185_let_inherited_units_hold_minutes.ts";
import * as requireTimeOffDaysMinutes from "./2026123190_require_time_off_days_minutes.ts";
import * as dropPolicyTypesArrivalUnit from "./2026123191_drop_policy_types_arrival_unit.ts";
import * as addCarryOverTiers from "./2026123200_add_carry_over_tiers.ts";
import * as letCarryOverTiersCarryWithoutLimit from "./2026123201_let_carry_over_tiers_carry_without_limit.ts";
import * as letCarriedDaysPassThrough from "./2026123203_let_carried_days_pass_through.ts";
import * as letASecondTierCarryBesideTheFirst from "./2026123205_let_a_second_tier_carry_beside_the_first.ts";
import * as createCarryOverExtensions from "./2026123206_create_carry_over_extensions.ts";
import * as addCarryOversDeficit from "./2026123207_add_carry_overs_deficit.ts";
import * as stopWritingOldCarryOverColumns from "./2026123210_stop_writing_old_carry_over_columns.ts";
import * as dropOldCarryOverColumns from "./2026123211_drop_old_carry_over_columns.ts";
import * as createToolKeys from "./2026123220_create_tool_keys.ts";
import * as addPolicyTypesAccrual from "./2026123230_add_policy_types_accrual.ts";
import * as addPolicyTypesPausedBy from "./2026123240_add_policy_types_paused_by.ts";
import * as addPolicyTypesWaitingPeriod from "./2026123250_add_policy_types_waiting_period.ts";
import * as addCarryOversWaitingPeriod from "./2026123260_add_carry_overs_waiting_period.ts";
import * as addCarryOversPausedBy from "./2026123270_add_carry_overs_paused_by.ts";
import * as createTimeOffGiven from "./2026123290_create_time_off_given.ts";
import * as addNoticeSchedulingRules from "./2026123330_add_notice_scheduling_rules.ts";
import * as createPolicyTypeSchedulingRules from "./2026123300_create_policy_type_scheduling_rules.ts";
import * as addSchedulingRulesRequirements from "./2026123340_add_scheduling_rules_requirements.ts";
import * as addSchedulingRulesSeasons from "./2026123350_add_scheduling_rules_seasons.ts";
import * as addSchedulingRulesTotal from "./2026123580_add_scheduling_rules_total.ts";
import * as letHolidaysWorkingWeeksWin from "./2026123585_let_holidays_working_weeks_win.ts";
import * as addWholeFirstYear from "./2026123600_add_whole_first_year.ts";
import * as addDayCounts from "./2026123610_add_day_counts.ts";
import * as countRollingPeriodsInCalendarDays from "./2026123620_count_rolling_periods_in_calendar_days.ts";
import * as countArrivalsInCalendarDays from "./2026123630_count_arrivals_in_calendar_days.ts";
import * as addScalesUp from "./2026123640_add_scales_up.ts";
import * as addPoliciesTemplate from "./2026123650_add_policies_template.ts";
import * as addPoliciesTemplateDealtWith from "./2026123660_add_policies_template_dealt_with.ts";
import * as addPoliciesRegion from "./2026123670_add_policies_region.ts";
import * as letAdjustmentsBeInCalendarDays from "./2026123680_let_adjustments_be_in_calendar_days.ts";
import * as addAdjustmentsDayCount from "./2026123690_add_adjustments_day_count.ts";
import * as createCountedUntil from "./2026123695_create_counted_until.ts";
import * as addWholeLastYearFrom from "./2026123700_add_whole_last_year_from.ts";
import * as createYearlyAdditions from "./2026123710_create_yearly_additions.ts";
import * as letYearlyAdditionsChange from "./2026123720_let_yearly_additions_change.ts";
import * as addCanBeTaken from "./2026123730_add_can_be_taken.ts";
import * as addFirstYearByMonth from "./2026123740_add_first_year_by_month.ts";
import * as addApprovalSteps from "./2026123750_add_approval_steps.ts";
import * as createApprovalReminders from "./2026123760_create_approval_reminders.ts";
import * as countLeaveYearsInCalendarDays from "./2026123590_count_leave_years_in_calendar_days.ts";
import * as addSchedulingRulesTiedNotice from "./2026123360_add_scheduling_rules_tied_notice.ts";
import * as createRequirementReminders from "./2026123370_create_requirement_reminders.ts";
import * as addPolicyTypesPerOccasion from "./2026123380_add_policy_types_per_occasion.ts";
import * as createOccasions from "./2026123390_create_occasions.ts";
import * as addPolicyTypesPerRollingPeriod from "./2026123400_add_policy_types_per_rolling_period.ts";
import * as addOccasionDeadlinesAndMostBlocks from "./2026123410_add_occasion_deadlines_and_most_blocks.ts";
import * as countOccasionsInCalendarDays from "./2026123420_count_occasions_in_calendar_days.ts";
import * as createOccasionAdjustments from "./2026123430_create_occasion_adjustments.ts";
import * as createPolicyTypeCases from "./2026123450_create_policy_type_cases.ts";
import * as createRollingAdjustments from "./2026123480_create_rolling_adjustments.ts";
import * as keepRollingPeriodsUnit from "./2026123490_keep_rolling_periods_unit.ts";
import * as createCountingSince from "./2026123500_create_counting_since.ts";
import * as createPolicyTypeSteps from "./2026123510_create_policy_type_steps.ts";
import * as createCarryOverSteps from "./2026123520_create_carry_over_steps.ts";
import * as addWorkerCopiesServiceDate from "./2026123530_add_worker_copies_service_date.ts";
import * as addCarryOversCutFrom from "./2026123540_add_carry_overs_cut_from.ts";
import * as addLeaveYearsFromStartDate from "./2026123550_add_leave_years_from_start_date.ts";
import * as letClosedYearsBeRedrawn from "./2026123560_let_closed_years_be_redrawn.ts";
import * as letHistoryHoldRemovedChanges from "./2026123570_let_history_hold_removed_changes.ts";

/** Time's migrations, by name, in the order they run. */
export const migrations: Migrations = {
  "2026121300_create_worker_copies": createWorkerCopies,
  "2026121301_create_account_copies": createAccountCopies,
  "2026121302_create_list_cache": createListCache,
  "2026121303_create_legal_entity_and_pay_group_copies":
    createLegalEntityAndPayGroupCopies,
  "2026121304_create_holiday_country_years": createHolidayCountryYears,
  "2026121310_index_worker_copies_by_email": indexWorkerCopiesByEmail,
  "2026121500_create_history": createHistory,
  "2026121501_add_history_reason": addHistoryReason,
  "2026121502_create_types_and_policies": createTypesAndPolicies,
  "2026121503_seed_default_policy": seedDefaultPolicy,
  "2026121700_create_outbox": createOutbox,
  "2026121900_create_time_off": createTimeOff,
  "2026122200_create_adjustments": createAdjustments,
  "2026122300_add_time_off_counted_to": addTimeOffCountedTo,
  "2026122900_add_worker_copies_leaving_date": addWorkerCopiesLeavingDate,
  "2026123100_create_working_week_copies": createWorkingWeekCopies,
  "2026123101_add_policy_types_carry_over": addPolicyTypesCarryOver,
  "2026123102_create_carry_overs": createCarryOvers,
  "2026123103_let_carry_overs_carry_nothing": letCarryOversCarryNothing,
  "2026123104_add_policies_holidays": addPoliciesHolidays,
  "2026123105_add_carry_overs_floating_holidays": addCarryOversFloatingHolidays,
  "2026123106_add_policies_timesheet": addPoliciesTimesheet,
  "2026123107_create_timesheet_days": createTimesheetDays,
  "2026123108_add_timesheet_days_changed": addTimesheetDaysChanged,
  "2026123110_create_timesheet_reminders": createTimesheetReminders,
  "2026123111_add_legal_entity_copies_dates": addLegalEntityCopiesDates,
  "2026123120_create_policy_type_protectors": createPolicyTypeProtectors,
  "2026123121_add_policy_types_per_arrival": addPolicyTypesPerArrival,
  "2026123122_create_arrivals": createArrivals,
  "2026123125_create_carry_over_protected_days": createCarryOverProtectedDays,
  "2026123126_create_arrival_adjustments": createArrivalAdjustments,
  "2026123127_let_carry_overs_lose_protected_days":
    letCarryOversLoseProtectedDays,
  "2026123130_add_time_off_days_minutes": addTimeOffDaysMinutes,
  "2026123131_backfill_time_off_days_minutes": backfillTimeOffDaysMinutes,
  "2026123140_add_policies_standard_day": addPoliciesStandardDay,
  "2026123150_create_working_patterns": createWorkingPatterns,
  "2026123160_add_policy_types_unit": addPolicyTypesUnit,
  "2026123161_copy_policy_types_arrival_unit": copyPolicyTypesArrivalUnit,
  "2026123175_add_amounts_in_minutes": addAmountsInMinutes,
  "2026123180_add_policies_pro_rating": addPoliciesProRating,
  "2026123185_let_inherited_units_hold_minutes": letInheritedUnitsHoldMinutes,
  "2026123190_require_time_off_days_minutes": requireTimeOffDaysMinutes,
  "2026123191_drop_policy_types_arrival_unit": dropPolicyTypesArrivalUnit,
  "2026123200_add_carry_over_tiers": addCarryOverTiers,
  "2026123201_let_carry_over_tiers_carry_without_limit":
    letCarryOverTiersCarryWithoutLimit,
  "2026123203_let_carried_days_pass_through": letCarriedDaysPassThrough,
  "2026123205_let_a_second_tier_carry_beside_the_first":
    letASecondTierCarryBesideTheFirst,
  "2026123206_create_carry_over_extensions": createCarryOverExtensions,
  "2026123207_add_carry_overs_deficit": addCarryOversDeficit,
  "2026123210_stop_writing_old_carry_over_columns":
    stopWritingOldCarryOverColumns,
  "2026123211_drop_old_carry_over_columns": dropOldCarryOverColumns,
  "2026123220_create_tool_keys": createToolKeys,
  "2026123230_add_policy_types_accrual": addPolicyTypesAccrual,
  "2026123240_add_policy_types_paused_by": addPolicyTypesPausedBy,
  "2026123250_add_policy_types_waiting_period": addPolicyTypesWaitingPeriod,
  "2026123260_add_carry_overs_waiting_period": addCarryOversWaitingPeriod,
  "2026123270_add_carry_overs_paused_by": addCarryOversPausedBy,
  "2026123290_create_time_off_given": createTimeOffGiven,
  "2026123300_create_policy_type_scheduling_rules":
    createPolicyTypeSchedulingRules,
  "2026123330_add_notice_scheduling_rules": addNoticeSchedulingRules,
  "2026123340_add_scheduling_rules_requirements":
    addSchedulingRulesRequirements,
  "2026123350_add_scheduling_rules_seasons": addSchedulingRulesSeasons,
  "2026123360_add_scheduling_rules_tied_notice": addSchedulingRulesTiedNotice,
  "2026123370_create_requirement_reminders": createRequirementReminders,
  "2026123380_add_policy_types_per_occasion": addPolicyTypesPerOccasion,
  "2026123390_create_occasions": createOccasions,
  "2026123400_add_policy_types_per_rolling_period":
    addPolicyTypesPerRollingPeriod,
  "2026123410_add_occasion_deadlines_and_most_blocks":
    addOccasionDeadlinesAndMostBlocks,
  "2026123420_count_occasions_in_calendar_days": countOccasionsInCalendarDays,
  "2026123430_create_occasion_adjustments": createOccasionAdjustments,
  "2026123450_create_policy_type_cases": createPolicyTypeCases,
  "2026123480_create_rolling_adjustments": createRollingAdjustments,
  "2026123490_keep_rolling_periods_unit": keepRollingPeriodsUnit,
  "2026123500_create_counting_since": createCountingSince,
  "2026123510_create_policy_type_steps": createPolicyTypeSteps,
  "2026123520_create_carry_over_steps": createCarryOverSteps,
  "2026123530_add_worker_copies_service_date": addWorkerCopiesServiceDate,
  "2026123540_add_carry_overs_cut_from": addCarryOversCutFrom,
  "2026123550_add_leave_years_from_start_date": addLeaveYearsFromStartDate,
  "2026123560_let_closed_years_be_redrawn": letClosedYearsBeRedrawn,
  "2026123570_let_history_hold_removed_changes": letHistoryHoldRemovedChanges,
  "2026123580_add_scheduling_rules_total": addSchedulingRulesTotal,
  "2026123585_let_holidays_working_weeks_win": letHolidaysWorkingWeeksWin,
  "2026123590_count_leave_years_in_calendar_days":
    countLeaveYearsInCalendarDays,
  "2026123600_add_whole_first_year": addWholeFirstYear,
  "2026123610_add_day_counts": addDayCounts,
  "2026123620_count_rolling_periods_in_calendar_days":
    countRollingPeriodsInCalendarDays,
  "2026123630_count_arrivals_in_calendar_days": countArrivalsInCalendarDays,
  "2026123640_add_scales_up": addScalesUp,
  "2026123650_add_policies_template": addPoliciesTemplate,
  "2026123660_add_policies_template_dealt_with": addPoliciesTemplateDealtWith,
  "2026123670_add_policies_region": addPoliciesRegion,
  "2026123680_let_adjustments_be_in_calendar_days":
    letAdjustmentsBeInCalendarDays,
  "2026123690_add_adjustments_day_count": addAdjustmentsDayCount,
  "2026123695_create_counted_until": createCountedUntil,
  "2026123700_add_whole_last_year_from": addWholeLastYearFrom,
  "2026123710_create_yearly_additions": createYearlyAdditions,
  "2026123720_let_yearly_additions_change": letYearlyAdditionsChange,
  "2026123730_add_can_be_taken": addCanBeTaken,
  "2026123740_add_first_year_by_month": addFirstYearByMonth,
  "2026123750_add_approval_steps": addApprovalSteps,
  "2026123760_create_approval_reminders": createApprovalReminders,
};
