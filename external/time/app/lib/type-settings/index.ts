/**
 * A Type's settings in a Policy whole, put together from each setting's own
 * file beside this: as a form sends them, as rows store them and as a
 * Policy's Change holds them. Everything else goes through here. What
 * belongs to no one setting is here too: how the Type counts, and in what
 * unit, its own or left to the layers above. Client-safe.
 */
import { countingPers } from "../counting-change.ts";
import {
  byCounting,
  countsEveryDay,
  type Counting,
  type DayUnit,
  dayUnits,
  doesNotCount,
  inheritUnit,
  type PerLeaveYear,
  type PolicyEntry,
  policyMessages as messages,
  type TypeSettings,
  type Unit,
  units,
} from "../policies.ts";
import { type AccrualRow, accrualSetting } from "./accrual.ts";
import {
  type AllowanceRow,
  allowanceSetting,
  storedUnitOf,
} from "./allowance.ts";
import {
  approvalAndBackdating,
  type ApprovalAndBackdatingRow,
  perArrivalApprovalAndBackdating,
} from "./approval-and-backdating.ts";
import { arrival, type ArrivalRow } from "./arrival.ts";
import {
  type CarryOverRow,
  carryOverSetting,
  noCarryOverChange,
} from "./carry-over.ts";
import { occasion, type OccasionRow } from "./occasion.ts";
import { proRatingSetting, type ProRatingRow } from "./pro-rating.ts";
import { rolling, type RollingRow } from "./rolling.ts";
import {
  schedulingRulesSetting,
  type SchedulingRulesRow,
} from "./scheduling-rules.ts";
import { chosen, typedAmount } from "./sent.ts";
import type { Fields, FormContext, Issue } from "./setting.ts";
import { stepsSetting, type StepsRow } from "./steps.ts";
import {
  waitingPeriodSetting,
  type WaitingPeriodRow,
} from "./waiting-period.ts";

type YearlyRow = AllowanceRow &
  StepsRow &
  CarryOverRow &
  AccrualRow &
  WaitingPeriodRow &
  ProRatingRow &
  SchedulingRulesRow;

/** The rows a Type has in tables of their own, beside its `policy_types` row. */
type BesideRows = Pick<StepsRow, "steps"> &
  Pick<CarryOverRow, "tiers" | "protectors"> &
  Pick<SchedulingRulesRow, "rules"> &
  Pick<OccasionRow, "cases">;

/** A Type's `policy_types` row, but for whose it is. */
export type TypeColumns = Omit<
  ApprovalAndBackdatingRow & YearlyRow & RollingRow & OccasionRow & ArrivalRow,
  keyof BesideRows
> & {
  withdrawn: boolean;
  /** Whether it counts per Leave year: any other way says it doesn't count. */
  counts: boolean | null;
  unit: Unit | null;
};

/** Everything stored of what a Policy says of a Type. */
export interface TypeRows {
  columns: TypeColumns;
  beside: BesideRows;
}

/** The settings a Type has only where it counts per Leave year, side by side. */
const yearly = {
  write: (counting: PerLeaveYear, unit: Unit): Record<string, string> => ({
    ...allowanceSetting.form.write(counting, unit),
    ...proRatingSetting.form.write(counting, unit),
    ...accrualSetting.form.write(counting, unit),
    ...waitingPeriodSetting.form.write(counting, unit),
    ...carryOverSetting.form.write(counting, unit),
    ...schedulingRulesSetting.form.write(counting, unit),
    ...stepsSetting.form.write(counting, unit),
  }),
  read: (sent: Fields, context: FormContext, issue: Issue) => ({
    ...allowanceSetting.form.read(sent, context, issue),
    ...stepsSetting.form.read(
      sent,
      { ...context, allowance: typedAmount(sent, "allowance", context.unit) },
      issue,
    ),
    ...proRatingSetting.form.read(sent, context, issue),
    ...accrualSetting.form.read(sent, context, issue),
    ...schedulingRulesSetting.form.read(sent, context, issue),
    ...waitingPeriodSetting.form.read(sent, context, issue),
    ...carryOverSetting.form.read(sent, context, issue),
  }),
  toRow: (counting: PerLeaveYear, unit: Unit): YearlyRow => ({
    ...allowanceSetting.rows.write(counting, unit),
    ...stepsSetting.rows.write(counting, unit),
    ...proRatingSetting.rows.write(counting, unit),
    ...accrualSetting.rows.write(counting, unit),
    ...schedulingRulesSetting.rows.write(counting, unit),
    ...waitingPeriodSetting.rows.write(counting, unit),
    ...carryOverSetting.rows.write(counting, unit),
  }),
  fromRow: (row: YearlyRow, unit: Unit) => ({
    ...allowanceSetting.rows.read(row, unit),
    ...stepsSetting.rows.read(row, unit),
    ...proRatingSetting.rows.read(row, unit),
    ...accrualSetting.rows.read(row, unit),
    ...schedulingRulesSetting.rows.read(row, unit),
    ...waitingPeriodSetting.rows.read(row, unit),
    ...carryOverSetting.rows.read(row, unit),
  }),
  toChange: (counting: PerLeaveYear, unit: Unit) => ({
    ...allowanceSetting.change.write(counting, unit),
    ...stepsSetting.change.write(counting, unit),
    ...proRatingSetting.change.write(counting, unit),
    ...accrualSetting.change.write(counting, unit),
    ...schedulingRulesSetting.change.write(counting, unit),
    ...waitingPeriodSetting.change.write(counting, unit),
    ...carryOverSetting.change.write(counting, unit),
  }),
  fromChange: (change: Readonly<Record<string, unknown>>) => ({
    ...allowanceSetting.change.read(change),
    ...stepsSetting.change.read(change),
    ...proRatingSetting.change.read(change),
    ...accrualSetting.change.read(change),
    ...schedulingRulesSetting.change.read(change),
    ...waitingPeriodSetting.change.read(change),
    ...carryOverSetting.change.read(change),
  }),
};

/**
 * The form's fields that set `settings` whole, as the settings form sends
 * them: a field ticked is present, one not ticked absent. Counting per
 * Leave year or per Rolling period with its unit left to the layers above,
 * its amounts are in `inherited`, the unit they come to.
 */
export function settingsValues(
  settings: TypeSettings,
  inherited: DayUnit = "days",
): Record<string, string> {
  const { counting } = settings;
  const unit = counting.unit ?? inherited;
  return {
    ...approvalAndBackdating.form.write(settings, unit),
    counts: counting.per,
    ...(counting.unit
      ? { unit: counting.unit }
      : counting.per !== "none" && {
          unit: inheritUnit,
          inheritedUnit: inherited,
        }),
    ...byCounting<Record<string, string>>(counting, {
      none: () => ({}),
      leaveYear: (counting) => yearly.write(counting, unit),
      rolling: (counting) => rolling.form.write(counting, unit),
      occasion: (counting) => occasion.form.write(counting, unit),
      arrival: (counting) => arrival.form.write(counting, unit),
    }),
  };
}

/** What a form's fields come to, or each wrong field's first error. */
export type SettingsRead =
  | { ok: true; settings: TypeSettings }
  | { ok: false; errors: Partial<Record<string, string>> };

/** Whether `list`, JSON, says anything: malformed, it does. */
const saysAny = (list: string | undefined) =>
  list !== undefined && list !== "" && list.replace(/\s/g, "") !== "[]";

/** Whether any of a Leave year's settings was sent. */
const sendsYearly = (sent: Fields) =>
  ["accrual", "waitingPeriod", "carriesOver", "deficitCarries"].some(
    (field) => sent[field] !== undefined,
  ) ||
  Object.keys(sent).some((field) => /^(protectedBy|pausedBy)\./.test(field)) ||
  saysAny(sent.steps) ||
  saysAny(sent.schedulingRules);

/** How a form says a Type counts, what's wrong with it said to `issue`. */
function countingSent(
  sent: Fields,
  newId: () => string,
  issue: Issue,
): Counting | undefined {
  const per = chosen(sent, "counts", countingPers, messages.counts, issue);
  if (per === undefined) {
    issue("counts", messages.counts);
    return undefined;
  }
  const said = chosen(
    sent,
    "unit",
    [...units, inheritUnit],
    messages.unit,
    issue,
  );
  const inherits = said === inheritUnit;
  const unit = inherits
    ? (dayUnits.find((known) => known === sent.inheritedUnit) ?? "days")
    : said;
  const context = { unit, newId };
  if (per === "arrival") {
    if (inherits) issue("unit", messages.unit);
    return arrival.form.read(sent, context, issue);
  }
  if (per === "occasion") {
    if (inherits) issue("unit", messages.occasionUnit);
    if (sendsYearly(sent)) issue("counts", messages.notPerOccasion);
    return occasion.form.read(sent, context, issue);
  }
  if (countsEveryDay(unit)) issue("unit", messages.unit);
  // Left to the layers above, it has none of its own.
  const own = inherits ? undefined : (unit as DayUnit | undefined);
  if (per === "none") return { ...doesNotCount, ...(own && { unit: own }) };
  if (per === "rolling") {
    if (sendsYearly(sent)) issue("counts", messages.notPerRolling);
    const { unit: read, ...setting } = rolling.form.read(sent, context, issue);
    return { ...setting, ...(!inherits && { unit: read }) };
  }
  return {
    per,
    // One that sends none is in days.
    ...(!inherits && { unit: own ?? "days" }),
    ...yearly.read(sent, context, issue),
  };
}

/**
 * All of a Type's settings, as a form's fields `sent` set them
 * (`settingsValues`), what's new in them given an id by `newId`. A Type
 * counted per Arrival always needs approval and is backdated without
 * limit, whatever's sent. One counted any way but per Leave year is
 * refused any of a Leave year's settings.
 */
export function readSettings(sent: Fields, newId: () => string): SettingsRead {
  const errors: Partial<Record<string, string>> = {};
  const issue: Issue = (field, message) => {
    errors[field] ??= message;
  };
  const counting = countingSent(sent, newId, issue);
  const approved =
    counting?.per === "arrival"
      ? perArrivalApprovalAndBackdating
      : approvalAndBackdating.form.read(
          sent,
          { unit: undefined, newId },
          issue,
        );
  return counting && Object.keys(errors).length === 0
    ? { ok: true, settings: { ...approved, counting } }
    : { ok: false, errors };
}

/** What a Type with none of the settings stores of them. */
const noRow = {
  ...approvalAndBackdating.rows.none,
  ...allowanceSetting.rows.none,
  ...stepsSetting.rows.none,
  ...proRatingSetting.rows.none,
  ...accrualSetting.rows.none,
  ...schedulingRulesSetting.rows.none,
  ...waitingPeriodSetting.rows.none,
  ...carryOverSetting.rows.none,
  ...rolling.rows.none,
  ...occasion.rows.none,
  ...arrival.rows.none,
};

/**
 * What `entry` is stored as: its `policy_types` row, with its unit, its own
 * or `null` to inherit, its amounts then in `inherited`, the unit the
 * layers above come to, and its rows `beside` that. The row says it counts
 * only where that's per Leave year.
 */
export function rowsOfEntry(
  entry: PolicyEntry,
  inherited: DayUnit = "days",
): TypeRows {
  if (entry === "withdrawn") {
    return split({ ...noRow, withdrawn: true, counts: null, unit: null });
  }
  const { counting } = entry;
  const unit = counting.unit ?? inherited;
  return split({
    ...noRow,
    withdrawn: false,
    counts: counting.per === "leaveYear",
    unit: counting.unit ?? null,
    ...approvalAndBackdating.rows.write(
      counting.per === "arrival" ? perArrivalApprovalAndBackdating : entry,
      unit,
    ),
    ...byCounting<object>(counting, {
      none: () => ({}),
      leaveYear: (counting) => yearly.toRow(counting, unit),
      rolling: (counting) => rolling.rows.write(counting, unit),
      occasion: (counting) => occasion.rows.write(counting, unit),
      arrival: (counting) => arrival.rows.write(counting, unit),
    }),
  });
}

const split = ({
  steps,
  tiers,
  protectors,
  rules,
  cases,
  ...columns
}: TypeColumns & BesideRows): TypeRows => ({
  columns,
  beside: { steps, tiers, protectors, rules, cases },
});

/**
 * What a Policy says of a Type, from what's stored. A row that counts per
 * Arrival, per Occasion or per Rolling period has the columns only that way
 * fills, though it says it doesn't count.
 */
export function entryOfRows({ columns, beside }: TypeRows): PolicyEntry {
  if (columns.withdrawn) return "withdrawn";
  return {
    ...approvalAndBackdating.rows.read(columns, columns.unit ?? "days"),
    counting: countingOfRow({ ...columns, ...beside }),
  };
}

function countingOfRow(row: TypeColumns & BesideRows): Counting {
  const { unit } = row;
  const dayUnit = unit === "hours" ? "hours" : "days";
  if (row.windowOpensWeeks !== null) return arrival.rows.read(row, unit!);
  if (row.occasionByCase || row.occasionGives !== null) {
    return occasion.rows.read(row, unit!);
  }
  if (row.rollingRuns !== null) {
    const { unit: read, ...setting } = rolling.rows.read(row, dayUnit);
    return { ...setting, ...(unit !== null && { unit: read }) };
  }
  if (!row.counts) {
    return unit === null || countsEveryDay(unit)
      ? doesNotCount
      : { ...doesNotCount, unit };
  }
  return {
    per: "leaveYear",
    ...(unit !== null && { unit: dayUnit }),
    ...yearly.fromRow(row, storedUnitOf(row)),
  };
}

/**
 * What a Policy's Change holds of a Type it touched: `withdrawn`, its
 * settings, its amounts in its unit or, left to the layers above, in
 * `inherited`, or `null` when it sets nothing. What a Type hasn't is left
 * out, so a Change of one without a setting reads as it did before there
 * was one.
 */
export function changeValueOf(
  entry: PolicyEntry | undefined,
  inherited: DayUnit = "days",
) {
  if (entry === undefined) return null;
  if (entry === "withdrawn") return "withdrawn";
  const { counting } = entry;
  const unit = counting.unit ?? inherited;
  return {
    ...approvalAndBackdating.change.write(
      counting.per === "arrival" ? perArrivalApprovalAndBackdating : entry,
      unit,
    ),
    counts: counting.per === "leaveYear",
    allowance: null,
    ...noCarryOverChange,
    ...byCounting<Record<string, unknown>>(counting, {
      none: ({ unit }) => ({ ...(unit && { unit }) }),
      leaveYear: (counting) => ({
        ...(counting.unit && { unit: counting.unit }),
        ...yearly.toChange(counting, unit),
      }),
      rolling: (counting) => rolling.change.write(counting, unit),
      occasion: (counting) => occasion.change.write(counting, unit),
      arrival: (counting) => arrival.change.write(counting, unit),
    }),
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/**
 * The settings a Policy's Change holds of a Type, `value` anything but
 * `null` or `withdrawn`, whenever it was made: nothing where it isn't one.
 */
export function settingsOfChange(value: unknown): TypeSettings | undefined {
  if (
    !isRecord(value) ||
    typeof value.approval !== "boolean" ||
    typeof value.counts !== "boolean" ||
    !["none", "days", "unlimited"].includes(value.backdating as string)
  ) {
    return undefined;
  }
  return {
    ...approvalAndBackdating.change.read(value),
    counting: isRecord(value.occasion)
      ? occasion.change.read(value)
      : isRecord(value.rolling)
        ? rolling.change.read(value)
        : (value.arrivalUnit ?? null) !== null
          ? arrival.change.read(value)
          : value.counts
            ? {
                per: "leaveYear",
                // Only a Change of one in hours has its Allowance in minutes.
                ...(typeof value.allowanceMinutes === "number" && {
                  unit: "hours" as const,
                }),
                ...yearly.fromChange(value),
              }
            : doesNotCount,
  };
}
