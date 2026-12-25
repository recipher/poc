// A Policy's rows as the database gives them, and the Policies in use read
// from them: one home for what the Policies pages, Workers' Working
// calendars and Holidays switches resolve Effective Policies from.
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { OccasionCase } from "../lib/cases.ts";
import { type DeadlineKind, deadlineFrom } from "../lib/deadlines.ts";
import {
  type ArrivalUnit,
  countsEveryDay,
  doesNotCount,
  type Accrual,
  type Tier,
  type TierNumber,
  tiersFrom,
  unlimited,
  type Counting,
  type Holidays,
  type HolidaysKind,
  type OccasionGives,
  type PolicyEntry,
  type Protector,
  type Timesheet,
  type TimesheetState,
  type Unit,
  type WindowCloseUnit,
} from "../lib/policies.ts";
import { type LeaveYear } from "../lib/leave-year-setting.ts";
import type { RollingLengthUnit, RollingRuns } from "../lib/rolling-setting.ts";
import {
  type SchedulingRuleUnit,
  type SchedulingRule,
  schedulingRuleOf,
  type SchedulingRuleKind,
} from "../lib/scheduling.ts";
import type { StepsCountFrom } from "../lib/steps.ts";
import type { Policy } from "./policies-data.ts";
import { type StepColumns, stepsFromRows } from "./step-columns.server.ts";
import {
  type WaitingPeriodColumns,
  waitingPeriodSettingFrom,
} from "./waiting-period-columns.server.ts";

/** A `policy_types` row as the database gives it. */
interface PolicyTypeRow extends WaitingPeriodColumns {
  typeId: string;
  withdrawn: boolean;
  approval: boolean | null;
  backdating: "none" | "days" | "unlimited" | null;
  backdatingDays: number | null;
  counts: boolean | null;
  unit: Unit | null;
  allowance: string | null;
  allowanceMinutes: number | null;
  stepsCountFrom: StepsCountFrom | null;
  carryOverDeficit: boolean;
  arrivalAllowance: string | null;
  arrivalAllowanceMinutes: number | null;
  arrivalAllowanceSeveral: string | null;
  arrivalAllowanceSeveralMinutes: number | null;
  windowOpensWeeks: number | null;
  windowCloses: number | null;
  windowClosesUnit: WindowCloseUnit | null;
  mostBlocks: number | null;
  occasionByCase: boolean;
  occasionGives: OccasionGives | null;
  occasionAllowance: string | null;
  occasionAllowanceMinutes: number | null;
  occasionDeadlineBy: DeadlineKind | null;
  occasionDeadlineCount: number | null;
  occasionDeadlineUnit: WindowCloseUnit | null;
  occasionMostBlocks: number | null;
  rollingAllowance: string | null;
  rollingAllowanceMinutes: number | null;
  rollingLength: number | null;
  rollingLengthUnit: RollingLengthUnit | null;
  rollingRuns: RollingRuns | null;
  proRate: boolean | null;
  accrual: Accrual | null;
  pausedBy: string[];
}

/** A `policy_type_protectors` row as the database gives it. */
export interface ProtectorRow {
  policyId: string;
  typeId: string;
  protectorTypeId: string;
  expiryMonths: number | null;
}

/** A `policy_type_tiers` row as the database gives it. */
export interface TierRow {
  policyId: string;
  typeId: string;
  tier: TierNumber;
  cap: string | null;
  capMinutes: number | null;
  noLimit: boolean;
  expiryMonths: number | null;
}

/** A `policy_type_scheduling_rules` row as the database gives it. */
export interface SchedulingRuleRow {
  policyId: string;
  typeId: string;
  position: number;
  id: string;
  kind: SchedulingRuleKind;
  length: string;
  lengthUnit: SchedulingRuleUnit;
  seasonFromDay: number | null;
  seasonFromMonth: number | null;
  seasonToDay: number | null;
  seasonToMonth: number | null;
  tiedTo: string | null;
}

/** A `policy_type_cases` row as the database gives it. */
export interface CaseRow {
  policyId: string;
  typeId: string;
  position: number;
  name: string;
  allowance: string | null;
  allowanceMinutes: number | null;
  deadlineBy: DeadlineKind | null;
  deadlineCount: number | null;
  deadlineUnit: WindowCloseUnit | null;
  mostBlocks: number | null;
}

/** A `policy_type_steps` row as the database gives it. */
export interface StepRow extends StepColumns {
  policyId: string;
  typeId: string;
}

/** A Type's Cases from their rows, in their order. */
const casesFromRows = (
  rows: readonly CaseRow[],
  inHours: boolean,
): OccasionCase[] =>
  [...rows]
    .sort((a, b) => a.position - b.position)
    .map((row) => ({
      name: row.name,
      allowance: amountOf(inHours, row.allowance, row.allowanceMinutes),
      deadline: deadlineFrom(
        row.deadlineBy,
        row.deadlineCount,
        row.deadlineUnit,
      ),
      mostBlocks: row.mostBlocks,
    }));

/** A Type's Scheduling rules from their rows, in their order. */
const schedulingRulesFromRows = (
  rows: readonly SchedulingRuleRow[],
): SchedulingRule[] =>
  [...rows]
    .sort((a, b) => a.position - b.position)
    .map((row) =>
      // The checks keep months to notice, and a Season, all four parts of
      // it, to a Requirement.
      schedulingRuleOf(
        row.kind,
        { amount: Number(row.length), unit: row.lengthUnit },
        row.id,
        row.seasonFromDay === null
          ? undefined
          : {
              from: { day: row.seasonFromDay, month: row.seasonFromMonth! },
              to: { day: row.seasonToDay!, month: row.seasonToMonth! },
            },
        row.tiedTo ?? undefined,
      ),
    );

/** The first Tier of a rule stored without one: it carries nothing. */
const noTier: Pick<TierRow, "cap" | "capMinutes" | "noLimit" | "expiryMonths"> =
  { cap: null, capMinutes: null, noLimit: false, expiryMonths: null };

/** A stored amount: `numeric` days or weeks, or whole minutes in hours. */
const amountOf = (
  inHours: boolean,
  days: string | null,
  minutes: number | null,
) => (inHours ? minutes : days === null ? null : Number(days));

/**
 * How a Type counts, from its `policy_types` row, its amounts in its unit:
 * in hours from the minutes columns, else the day (or week) columns. A
 * row counting per Arrival, the one with a Window, always has a unit, as
 * does one counting per Occasion, the one that says what it gives for one,
 * or that it's by Case, those in rows of their own: rows an older server's
 * write left behind, the Type no longer by Case, say nothing.
 * One counting per Rolling period is the one that says which way it runs. A
 * row with no unit leaves it to the layers above, its amounts in whichever
 * columns it set, the unit they came to when it was written (ADR 0086).
 */
function countingOf(
  row: PolicyTypeRow,
  protectors: readonly ProtectorRow[],
  tiers: readonly TierRow[],
  rules: readonly SchedulingRuleRow[],
  cases: readonly CaseRow[],
  stepRows: readonly StepRow[],
): Counting {
  const inHours = row.unit === "hours";
  if (row.windowOpensWeeks !== null) {
    return {
      per: "arrival",
      unit: row.unit as ArrivalUnit,
      allowance: amountOf(
        inHours,
        row.arrivalAllowance,
        row.arrivalAllowanceMinutes,
      ),
      allowanceForSeveral: amountOf(
        inHours,
        row.arrivalAllowanceSeveral,
        row.arrivalAllowanceSeveralMinutes,
      ),
      window: {
        opensWeeksBefore: row.windowOpensWeeks!,
        closes: { count: row.windowCloses!, unit: row.windowClosesUnit! },
      },
      mostBlocks: row.mostBlocks,
    };
  }
  if (row.occasionByCase) {
    return {
      per: "occasion",
      unit: row.unit!,
      proRate: row.proRate!,
      gives: { cases: casesFromRows(cases, inHours) },
    };
  }
  if (row.occasionGives !== null) {
    return {
      per: "occasion",
      unit: row.unit!,
      proRate: row.proRate!,
      gives: {
        allowance: amountOf(
          inHours,
          row.occasionAllowance,
          row.occasionAllowanceMinutes,
        ),
        deadline: deadlineFrom(
          row.occasionDeadlineBy,
          row.occasionDeadlineCount,
          row.occasionDeadlineUnit,
        ),
        mostBlocks: row.occasionMostBlocks,
      },
    };
  }
  if (row.rollingRuns !== null) {
    return {
      per: "rolling",
      ...(row.unit !== null && { unit: inHours ? "hours" : "days" }),
      allowance: amountOf(
        row.rollingAllowance === null,
        row.rollingAllowance,
        row.rollingAllowanceMinutes,
      )!,
      length: { count: row.rollingLength!, unit: row.rollingLengthUnit! },
      runs: row.rollingRuns,
      proRate: row.proRate!,
    };
  }
  if (!row.counts) {
    return row.unit === null || countsEveryDay(row.unit)
      ? doesNotCount
      : { ...doesNotCount, unit: row.unit };
  }
  const minutes = inHours || (row.unit === null && row.allowance === null);
  // Its rule's Tiers (ADR 0088): a row with none carries nothing.
  const tierOf = (row: typeof noTier): Tier => ({
    cap: row.noLimit ? unlimited : amountOf(minutes, row.cap, row.capMinutes),
    expiryMonths: row.expiryMonths,
  });
  const first = tiers.find(({ tier }) => tier === 1) ?? noTier;
  const second = tiers.find(({ tier }) => tier === 2);
  const waitingPeriod = waitingPeriodSettingFrom(row);
  const steps = stepsFromRows(
    stepRows,
    minutes ? "hours" : "days",
    row.stepsCountFrom,
  );
  return {
    per: "leaveYear",
    ...(row.unit !== null && { unit: inHours ? "hours" : "days" }),
    allowance: amountOf(minutes, row.allowance, row.allowanceMinutes)!,
    ...(steps && { steps }),
    carryOver: {
      tiers: tiersFrom(tierOf(first), second && tierOf(second)),
      deficitCarries: row.carryOverDeficit,
      protectedBy: protectorsFromRows(protectors),
    },
    ...(row.proRate !== null && { proRate: row.proRate }),
    ...(row.accrual !== null && { accrual: row.accrual }),
    ...(row.pausedBy.length > 0 && { pausedBy: [...row.pausedBy].sort() }),
    ...(waitingPeriod !== null && { waitingPeriod }),
    ...(rules.length > 0 && {
      schedulingRules: schedulingRulesFromRows(rules),
    }),
  };
}

/**
 * What a Policy says of a Type, from its `policy_types` row and the
 * `policy_type_protectors` rows of its protecting Types and the
 * `policy_type_tiers` rows of its rule's Tiers, read only for a Type that
 * counts per Leave year, by the protecting Type's id, and the
 * `policy_type_scheduling_rules` rows of its Scheduling rules, read only
 * for one that counts per Leave year too, and the `policy_type_cases` rows
 * of its Cases, for one that counts per Occasion by Case, and the
 * `policy_type_steps` rows of its Steps, for one per Leave year. A row with
 * per-Arrival columns counts per Arrival, and one with per-Occasion
 * columns per Occasion, or per-Rolling-period ones per Rolling period,
 * though it says it doesn't count for the server a deploy behind.
 */
export function entryOf(
  row: PolicyTypeRow,
  protectors: readonly ProtectorRow[],
  tiers: readonly TierRow[],
  rules: readonly SchedulingRuleRow[] = [],
  cases: readonly CaseRow[] = [],
  steps: readonly StepRow[] = [],
): PolicyEntry {
  if (row.withdrawn) return "withdrawn";
  return {
    approval: row.approval!,
    backdating:
      row.backdating === "days" ? row.backdatingDays! : row.backdating!,
    counting: countingOf(row, protectors, tiers, rules, cases, steps),
  };
}

/** Protecting Types from their rows, by the protecting Type's id. */
const protectorsFromRows = (rows: readonly ProtectorRow[]): Protector[] =>
  rows
    .map(({ protectorTypeId, expiryMonths }) => ({
      typeId: protectorTypeId,
      expiryMonths,
    }))
    .sort((a, b) => (a.typeId < b.typeId ? -1 : a.typeId > b.typeId ? 1 : 0));

/** A Policy's row as a write locks and reads it. */
export const policyColumns = [
  "id",
  "version",
  "country",
  "accountId",
  "leaveYearMonth",
  "leaveYearDay",
  "leaveYearMonthsAfterStart",
  "holidays",
  "holidaysTypeId",
  "timesheet",
  "timesheetFrom",
  "standardDayMinutes",
  "fullTimeWeekDays",
  "fullTimeWeekMinutes",
  "removed",
] as const;

export type PolicyRow = {
  id: string;
  version: number;
  country: string | null;
  accountId: string | null;
  leaveYearMonth: number | null;
  leaveYearDay: number | null;
  leaveYearMonthsAfterStart: number | null;
  holidays: HolidaysKind | null;
  holidaysTypeId: string | null;
  timesheet: TimesheetState | null;
  timesheetFrom: string | null;
  standardDayMinutes: number | null;
  fullTimeWeekDays: number | null;
  fullTimeWeekMinutes: number | null;
  removed: boolean;
};

/**
 * When a Policy starts a Leave year, from its row: `null` when it leaves it
 * unset. Months after the Start date win over the day and month the Default
 * Policy keeps beside them (ADR 0104).
 */
export function leaveYearIn({
  leaveYearMonthsAfterStart: months,
  leaveYearDay: day,
  leaveYearMonth: month,
}: Pick<
  PolicyRow,
  "leaveYearMonthsAfterStart" | "leaveYearDay" | "leaveYearMonth"
>): LeaveYear | null {
  if (months !== null) return { from: "startDate", months };
  return day === null || month === null ? null : { day, month };
}

/** A Policy's Full-time week, from its row: `null` when it leaves it blank. */
export const fullTimeWeekOf = ({
  fullTimeWeekDays,
  fullTimeWeekMinutes,
}: Pick<PolicyRow, "fullTimeWeekDays" | "fullTimeWeekMinutes">) =>
  fullTimeWeekDays === null || fullTimeWeekMinutes === null
    ? null
    : { days: fullTimeWeekDays, minutes: fullTimeWeekMinutes };

/** A Policy's Holidays, from its row: `null` when it leaves them unset. */
export function holidaysOf({
  holidays,
  holidaysTypeId,
}: Pick<PolicyRow, "holidays" | "holidaysTypeId">): Holidays | null {
  if (holidays === null) return null;
  return holidays === "floating"
    ? { kind: "floating", typeId: holidaysTypeId! }
    : { kind: "fixed" };
}

/** A Policy's Timesheet, from its row: `null` when it leaves it blank. */
export function timesheetOf({
  timesheet,
  timesheetFrom,
}: Pick<PolicyRow, "timesheet" | "timesheetFrom">): Timesheet | null {
  if (timesheet === null) return null;
  return timesheet === "required"
    ? { state: "required", from: timesheetFrom! }
    : { state: timesheet };
}

/**
 * A Policy as its page shows it, from its row, its `policy_types` rows and
 * their `policy_type_protectors`, `policy_type_tiers`,
 * `policy_type_scheduling_rules`, `policy_type_cases` and
 * `policy_type_steps` rows.
 */
export function policyOf(
  row: PolicyRow,
  types: readonly PolicyTypeRow[],
  protectors: readonly ProtectorRow[],
  tiers: readonly TierRow[],
  rules: readonly SchedulingRuleRow[],
  cases: readonly CaseRow[],
  steps: readonly StepRow[],
): Policy {
  return {
    id: row.id,
    version: row.version,
    country: row.country as Country | null,
    accountId: row.accountId,
    leaveYear: leaveYearIn(row),
    entries: Object.fromEntries(
      types.map((type) => [
        type.typeId,
        entryOf(
          type,
          protectors.filter(({ typeId }) => typeId === type.typeId),
          tiers.filter(({ typeId }) => typeId === type.typeId),
          rules.filter(({ typeId }) => typeId === type.typeId),
          cases.filter(({ typeId }) => typeId === type.typeId),
          steps.filter(({ typeId }) => typeId === type.typeId),
        ),
      ]),
    ),
    holidays: holidaysOf(row),
    timesheet: timesheetOf(row),
    standardDay: row.standardDayMinutes,
    fullTimeWeek: fullTimeWeekOf(row),
  };
}

/**
 * Every Policy in use on `db`, the Default among them: what a Worker's
 * Effective Policy is resolved from. With `country`, only the Default and
 * that Country's Policies, all a Worker there's stack is made of.
 */
export async function readPoliciesInUse(
  db: Kysely<DB>,
  country?: Country,
): Promise<Policy[]> {
  const [rows, types, protectors, tiers, rules, cases, steps] =
    await Promise.all([
      db
        .selectFrom("policies")
        .select(policyColumns)
        .where("removed", "=", false)
        .$if(country !== undefined, (qb) =>
          qb.where((eb) =>
            eb.or([eb("country", "is", null), eb("country", "=", country!)]),
          ),
        )
        .execute(),
      db
        .selectFrom("policyTypes")
        .innerJoin("policies", "policies.id", "policyTypes.policyId")
        .selectAll("policyTypes")
        .where("policies.removed", "=", false)
        .$if(country !== undefined, (qb) =>
          qb.where((eb) =>
            eb.or([
              eb("policies.country", "is", null),
              eb("policies.country", "=", country!),
            ]),
          ),
        )
        .execute(),
      db
        .selectFrom("policyTypeProtectors")
        .innerJoin("policies", "policies.id", "policyTypeProtectors.policyId")
        .selectAll("policyTypeProtectors")
        .where("policies.removed", "=", false)
        .$if(country !== undefined, (qb) =>
          qb.where((eb) =>
            eb.or([
              eb("policies.country", "is", null),
              eb("policies.country", "=", country!),
            ]),
          ),
        )
        .execute(),
      db
        .selectFrom("policyTypeTiers")
        .innerJoin("policies", "policies.id", "policyTypeTiers.policyId")
        .selectAll("policyTypeTiers")
        .where("policies.removed", "=", false)
        .$if(country !== undefined, (qb) =>
          qb.where((eb) =>
            eb.or([
              eb("policies.country", "is", null),
              eb("policies.country", "=", country!),
            ]),
          ),
        )
        .execute(),
      db
        .selectFrom("policyTypeSchedulingRules")
        .innerJoin(
          "policies",
          "policies.id",
          "policyTypeSchedulingRules.policyId",
        )
        .selectAll("policyTypeSchedulingRules")
        .where("policies.removed", "=", false)
        .$if(country !== undefined, (qb) =>
          qb.where((eb) =>
            eb.or([
              eb("policies.country", "is", null),
              eb("policies.country", "=", country!),
            ]),
          ),
        )
        .execute(),
      db
        .selectFrom("policyTypeCases")
        .innerJoin("policies", "policies.id", "policyTypeCases.policyId")
        .selectAll("policyTypeCases")
        .where("policies.removed", "=", false)
        .$if(country !== undefined, (qb) =>
          qb.where((eb) =>
            eb.or([
              eb("policies.country", "is", null),
              eb("policies.country", "=", country!),
            ]),
          ),
        )
        .execute(),
      db
        .selectFrom("policyTypeSteps")
        .innerJoin("policies", "policies.id", "policyTypeSteps.policyId")
        .selectAll("policyTypeSteps")
        .where("policies.removed", "=", false)
        .$if(country !== undefined, (qb) =>
          qb.where((eb) =>
            eb.or([
              eb("policies.country", "is", null),
              eb("policies.country", "=", country!),
            ]),
          ),
        )
        .execute(),
    ]);
  return rows.map((row) =>
    policyOf(
      row,
      types.filter(({ policyId }) => policyId === row.id),
      protectors.filter(({ policyId }) => policyId === row.id),
      tiers.filter(({ policyId }) => policyId === row.id),
      rules.filter(({ policyId }) => policyId === row.id),
      cases.filter(({ policyId }) => policyId === row.id),
      steps.filter(({ policyId }) => policyId === row.id),
    ),
  );
}
