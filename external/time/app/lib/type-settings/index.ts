import { countingPers } from "../counting-change.ts";
import {
  byCounting,
  type Counting,
  doesNotCount,
  inheritUnit,
  type LeaveYearUnit,
  leaveYearUnitOf,
  leaveYearUnits,
  type PerLeaveYear,
  type PolicyEntry,
  policyMessages as messages,
  type TypeSettings,
} from "../policies.ts";
import { type Unit, units } from "../unit-facts.ts";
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
import { type CanBeTakenRow, canBeTakenSetting } from "./can-be-taken.ts";
import {
  type CarryOverRow,
  carryOverSetting,
  noCarryOverChange,
} from "./carry-over.ts";
import { dayCountSetting, type DayCountRow } from "./day-count.ts";
import { occasion, type OccasionRow } from "./occasion.ts";
import { proRatingSetting, type ProRatingRow } from "./pro-rating.ts";
import { rolling, type RollingRow } from "./rolling.ts";
import {
  schedulingRulesSetting,
  type SchedulingRulesRow,
} from "./scheduling-rules.ts";
import { chosen, typedAmount } from "./sent.ts";
import type { FieldOfSetting, Fields, Issue, Setting } from "./setting.ts";
import { stepsSetting, type StepsRow } from "./steps.ts";
import {
  waitingPeriodSetting,
  type WaitingPeriodRow,
} from "./waiting-period.ts";
import { type ScalingUpRow, scalingUpSetting } from "./scaling-up.ts";
import {
  type WholeFirstYearRow,
  wholeFirstYearSetting,
} from "./whole-first-year.ts";
import {
  type WholeLastYearRow,
  wholeLastYearSetting,
} from "./whole-last-year.ts";

type YearlyRow = WholeFirstYearRow &
  WholeLastYearRow &
  DayCountRow &
  ScalingUpRow &
  AllowanceRow &
  StepsRow &
  CarryOverRow &
  AccrualRow &
  CanBeTakenRow &
  WaitingPeriodRow &
  ProRatingRow &
  SchedulingRulesRow;

type BesideRows = Pick<StepsRow, "steps"> &
  Pick<CarryOverRow, "tiers" | "protectors"> &
  Pick<SchedulingRulesRow, "rules"> &
  Pick<OccasionRow, "cases">;

export type TypeColumns = Omit<
  ApprovalAndBackdatingRow & YearlyRow & RollingRow & OccasionRow & ArrivalRow,
  keyof BesideRows
> & {
  withdrawn: boolean;
  /** Whether it counts per Leave year: any other way says it doesn't count. */
  counts: boolean | null;
  unit: Unit | null;
};

export interface TypeRows {
  columns: TypeColumns;
  beside: BesideRows;
}

const everyYearlySetting = [
  dayCountSetting,
  allowanceSetting,
  stepsSetting,
  proRatingSetting,
  scalingUpSetting,
  accrualSetting,
  canBeTakenSetting,
  schedulingRulesSetting,
  waitingPeriodSetting,
  wholeFirstYearSetting,
  wholeLastYearSetting,
  carryOverSetting,
] as const;

const yearlySettings = everyYearlySetting as unknown as readonly Setting<
  PerLeaveYear,
  YearlyRow
>[];

/** What a form of a Type's settings sends that can be wrong. */
export type TypeSettingsField =
  | "counts"
  | "unit"
  | FieldOfSetting<
      | (typeof everyYearlySetting)[number]
      | typeof approvalAndBackdating
      | typeof rolling
      | typeof occasion
      | typeof arrival
    >;

const yearly = <Whole>(
  says: (setting: Setting<PerLeaveYear, YearlyRow>) => object,
) => Object.assign({}, ...yearlySettings.map(says)) as Whole;

type YearlySlices = Omit<PerLeaveYear, "per" | "unit">;

export function settingsValues(
  settings: TypeSettings,
  inherited: LeaveYearUnit,
): Record<string, string> {
  const { counting } = settings;
  const unit = counting.unit ?? inherited;
  return {
    ...approvalAndBackdating.form.write(settings, unit),
    counts: counting.per,
    ...(counting.unit
      ? { unit: counting.unit }
      : { unit: inheritUnit, inheritedUnit: inherited }),
    ...byCounting<Record<string, string>>(counting, {
      none: (counting) => dayCountSetting.form.write(counting, unit),
      leaveYear: (counting) => yearly(({ form }) => form.write(counting, unit)),
      rolling: (counting) => ({
        ...rolling.form.write(counting, unit),
        ...dayCountSetting.form.write(counting, unit),
      }),
      occasion: (counting) => ({
        ...occasion.form.write(counting, unit),
        ...dayCountSetting.form.write(counting, unit),
      }),
      arrival: (counting) => ({
        ...arrival.form.write(counting, unit),
        ...dayCountSetting.form.write(counting, unit),
      }),
    }),
  };
}

type SettingsRead =
  | { ok: true; settings: TypeSettings }
  | { ok: false; errors: Partial<Record<string, string>> };

/** Whether `list`, JSON, says anything: malformed, it does. */
const saysAny = (list: string | undefined) =>
  list !== undefined && list !== "" && list.replace(/\s/g, "") !== "[]";

const sendsYearly = (sent: Fields) =>
  [
    "accrual",
    "canBeTaken",
    "waitingPeriod",
    "wholeFirstYear",
    "firstYearByMonth",
    "wholeLastYearFrom",
    "scalesUp",
    "carriesOver",
    "deficitCarries",
  ].some((field) => sent[field] !== undefined) ||
  Object.keys(sent).some((field) => /^(protectedBy|pausedBy)\./.test(field)) ||
  saysAny(sent.steps) ||
  saysAny(sent.schedulingRules);

export const inheritedUnitSent = (sent: Fields): LeaveYearUnit =>
  leaveYearUnits.find((known) => known === sent.inheritedUnit) ?? "days";

function countingSent(
  sent: Fields,
  newId: () => string,
  issue: Issue<TypeSettingsField>,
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
  const unit = inherits ? inheritedUnitSent(sent) : said;
  const context = { unit, newId };
  if (per === "arrival") {
    if (inherits) issue("unit", messages.unit);
    return {
      ...arrival.form.read(sent, context, issue),
      ...dayCountSetting.form.read(sent, context, issue),
    };
  }
  if (per === "occasion") {
    if (inherits) issue("unit", messages.occasionUnit);
    if (sendsYearly(sent)) issue("counts", messages.notPerOccasion);
    return {
      ...occasion.form.read(sent, context, issue),
      ...dayCountSetting.form.read(sent, context, issue),
    };
  }
  if (per === "none") {
    if (unit === "weeks") issue("unit", messages.leaveYearUnit);
    return {
      ...doesNotCount,
      ...(!inherits && unit && { unit: leaveYearUnitOf(unit) }),
      ...dayCountSetting.form.read(sent, context, issue),
    };
  }
  if (per === "rolling") {
    if (unit === "weeks") issue("unit", messages.leaveYearUnit);
    if (sendsYearly(sent)) issue("counts", messages.notPerRolling);
    const { unit: read, ...setting } = rolling.form.read(sent, context, issue);
    return {
      ...setting,
      ...(!inherits && { unit: read }),
      ...dayCountSetting.form.read(sent, context, issue),
    };
  }
  if (unit === "weeks") issue("unit", messages.leaveYearUnit);
  const read: PerLeaveYear = {
    per,
    ...(!inherits && { unit: leaveYearUnitOf(unit ?? "days") }),
    ...yearly<YearlySlices>(({ form }) =>
      form.read(
        sent,
        { ...context, allowance: typedAmount(sent, "allowance", unit) },
        issue,
      ),
    ),
  };
  return read;
}

export function readSettings(sent: Fields, newId: () => string): SettingsRead {
  const errors: Partial<Record<string, string>> = {};
  const issue: Issue<TypeSettingsField> = (field, message) => {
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

const noRow = {
  ...approvalAndBackdating.rows.none,
  ...yearly<YearlyRow>(({ rows }) => rows.none),
  ...rolling.rows.none,
  ...occasion.rows.none,
  ...arrival.rows.none,
};

export function rowsOfEntry(
  entry: PolicyEntry,
  inherited: LeaveYearUnit,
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
      none: (counting) => dayCountSetting.rows.write(counting, unit),
      leaveYear: (counting) => yearly(({ rows }) => rows.write(counting, unit)),
      rolling: (counting) => ({
        ...rolling.rows.write(counting, unit),
        ...dayCountSetting.rows.write(counting, unit),
      }),
      occasion: (counting) => ({
        ...occasion.rows.write(counting, unit),
        ...dayCountSetting.rows.write(counting, unit),
      }),
      arrival: (counting) => ({
        ...arrival.rows.write(counting, unit),
        ...dayCountSetting.rows.write(counting, unit),
      }),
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
  if (row.windowOpensWeeks !== null) {
    return {
      ...arrival.rows.read(row, unit!),
      ...dayCountSetting.rows.read(row, unit!),
    };
  }
  if (row.occasionByCase || row.occasionGives !== null) {
    return {
      ...occasion.rows.read(row, unit!),
      ...dayCountSetting.rows.read(row, unit!),
    };
  }
  if (row.rollingRuns !== null) {
    const { unit: read, ...setting } = rolling.rows.read(row, unit ?? "days");
    return {
      ...setting,
      ...(unit !== null && { unit: read }),
      ...dayCountSetting.rows.read(row, unit ?? "days"),
    };
  }
  if (!row.counts) {
    return {
      ...doesNotCount,
      ...(unit !== null && { unit: leaveYearUnitOf(unit) }),
      ...dayCountSetting.rows.read(row, unit ?? "days"),
    };
  }
  return {
    per: "leaveYear",
    ...(unit !== null && { unit: leaveYearUnitOf(unit) }),
    ...yearly<YearlySlices>(({ rows }) => rows.read(row, storedUnitOf(row))),
  };
}

const unitOfChange = ({ unit }: Pick<Counting, "unit">, comesTo: Unit) =>
  unit
    ? { unit }
    : comesTo === "calendarDays"
      ? { inheritedUnit: comesTo }
      : {};

const saysCalendarDays = (value: Record<string, unknown>) =>
  [value.unit, value.inheritedUnit].includes("calendarDays");

/**
 * What a Policy's Change holds of a Type it touched: `withdrawn`, its
 * settings, its amounts in its unit or, left to the layers above, in
 * `inherited`, or `null` when it sets nothing. What a Type hasn't is left
 * out, so a Change of one without a setting reads as it did before there
 * was one.
 */
export function changeValueOf(
  entry: PolicyEntry | undefined,
  inherited: LeaveYearUnit,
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
      none: (counting) => ({
        ...unitOfChange(counting, unit),
        ...dayCountSetting.change.write(counting, unit),
      }),
      leaveYear: (counting) => ({
        ...unitOfChange(counting, unit),
        ...yearly<object>(({ change }) => change.write(counting, unit)),
      }),
      rolling: (counting) => ({
        ...rolling.change.write(counting, unit),
        ...dayCountSetting.change.write(counting, unit),
      }),
      occasion: (counting) => ({
        ...occasion.change.write(counting, unit),
        ...dayCountSetting.change.write(counting, unit),
      }),
      arrival: (counting) => ({
        ...arrival.change.write(counting, unit),
        ...dayCountSetting.change.write(counting, unit),
      }),
    }),
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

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
      ? {
          ...occasion.change.read(value),
          ...dayCountSetting.change.read(value),
        }
      : isRecord(value.rolling)
        ? {
            ...rolling.change.read(value),
            ...dayCountSetting.change.read(value),
          }
        : (value.arrivalUnit ?? null) !== null
          ? {
              ...arrival.change.read(value),
              ...dayCountSetting.change.read(value),
            }
          : value.counts
            ? {
                per: "leaveYear",
                // Only a Change of one in hours has its Allowance in minutes.
                ...(typeof value.allowanceMinutes === "number"
                  ? { unit: "hours" as const }
                  : saysCalendarDays(value) && {
                      unit: "calendarDays" as const,
                    }),
                ...yearly<YearlySlices>(({ change }) => change.read(value)),
              }
            : {
                ...doesNotCount,
                ...(saysCalendarDays(value) && {
                  unit: "calendarDays" as const,
                }),
                ...dayCountSetting.change.read(value),
              },
  };
}
