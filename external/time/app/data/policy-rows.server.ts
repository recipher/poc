import type { Author } from "@poc/db";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { casesOf, listsCases } from "../lib/cases.ts";
import type { DeadlineKind } from "../lib/deadlines.ts";
import {
  byCounting,
  type Accrual,
  type Backdating,
  countsEveryDay,
  type DayUnit,
  type OccasionAmount,
  type OccasionGives,
  type PolicyEntry,
  type Protector,
  type TypeSettings,
  type TierNumber,
  unlimited,
  type Unit,
  type WindowCloseUnit,
} from "../lib/policies.ts";
import type { RollingLengthUnit, RollingRuns } from "../lib/rolling-setting.ts";
import {
  isNotice,
  isRequirement,
  type SchedulingRule,
  withoutOrphanedNotice,
} from "../lib/scheduling.ts";
import {
  inOrderOfService,
  type Steps,
  type StepsCountFrom,
} from "../lib/steps.ts";
import { ulid } from "../lib/ulid.ts";
import {
  entryOf,
  holidaysOf,
  policyColumns,
  policyOf,
  timesheetOf,
  type PolicyRow,
  leaveYearIn,
} from "./policies-in-use.server.ts";
import type { Policy } from "./policies-data.ts";
import { stepColumns } from "./step-columns.server.ts";
import {
  type WaitingPeriodColumns,
  waitingPeriodSettingColumns,
} from "./waiting-period-columns.server.ts";

/** How a Type counts, as its `policy_types` row stores it. */
interface StoredCounting extends WaitingPeriodColumns {
  counts: boolean;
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

/** The Waiting period columns of a row that leaves it to the layer above. */
const noWaitingPeriod = waitingPeriodSettingColumns(null);

/** The per-Arrival columns of a row that doesn't count per Arrival. */
const noArrival = {
  arrivalAllowance: null,
  arrivalAllowanceMinutes: null,
  arrivalAllowanceSeveral: null,
  arrivalAllowanceSeveralMinutes: null,
  windowOpensWeeks: null,
  windowCloses: null,
  windowClosesUnit: null,
  mostBlocks: null,
} as const;

/** The per-Occasion columns of a row that doesn't count per Occasion. */
const noOccasion = {
  occasionByCase: false,
  occasionGives: null,
  occasionAllowance: null,
  occasionAllowanceMinutes: null,
  occasionDeadlineBy: null,
  occasionDeadlineCount: null,
  occasionDeadlineUnit: null,
  occasionMostBlocks: null,
} as const;

/** The per-Rolling-period columns of a row that doesn't count per one. */
const noRolling = {
  rollingAllowance: null,
  rollingAllowanceMinutes: null,
  rollingLength: null,
  rollingLengthUnit: null,
  rollingRuns: null,
} as const;

/**
 * The carry-over and Steps columns of a row that doesn't count per Leave
 * year: its Steps are in `policy_type_steps` (ADR 0105), its
 * rule's Tiers are in `policy_type_tiers` (ADR 0088), and the old cap and
 * expiry columns are no longer written.
 */
const noYearlyColumns = {
  carryOverDeficit: false,
  stepsCountFrom: null,
} as const;

/** A number of days or weeks as `numeric` stores it, or `null`. */
const storedNumber = (value: number | null) =>
  value === null ? null : String(value);

/**
 * An amount in `unit` as its columns store it: whole minutes in hours,
 * else `numeric` days or weeks, the other column `null`.
 */
const storedAmount = (unit: Unit, value: number | null) =>
  unit === "hours"
    ? { days: null, minutes: value }
    : { days: storedNumber(value), minutes: null };

/**
 * A Type's settings as its `policy_types` row stores them, with its unit:
 * its own, or `null` to inherit, its amounts then in `inherited`, the unit
 * the layers above come to. A Type
 * counted per Arrival always needs approval and is backdated without limit
 * (its Window limits it), and its row says it doesn't count, as does one
 * counted per Rolling period or per Occasion, which is never pro-rated in
 * weeks or calendar days.
 */
export function storedSettings(
  { approval, backdating, counting }: TypeSettings,
  inherited: DayUnit = "days",
) {
  const perArrival = counting.per === "arrival";
  const fixedBackdating: Backdating = perArrival ? "unlimited" : backdating;
  return {
    withdrawn: false,
    approval: perArrival || approval,
    backdating:
      typeof fixedBackdating === "number" ? ("days" as const) : fixedBackdating,
    backdatingDays:
      typeof fixedBackdating === "number" ? fixedBackdating : null,
    ...byCounting<StoredCounting>(counting, {
      none: ({ unit = null }) => ({
        counts: false,
        unit,
        allowance: null,
        allowanceMinutes: null,
        ...noYearlyColumns,
        ...noOccasion,
        ...noRolling,
        ...noArrival,
        proRate: null,
        accrual: null,
        pausedBy: [],
        ...noWaitingPeriod,
      }),
      leaveYear: ({
        unit,
        allowance,
        steps,
        carryOver,
        proRate = null,
        accrual = null,
        pausedBy = [],
        waitingPeriod = null,
      }) => {
        const allowed = storedAmount(unit ?? inherited, allowance);
        return {
          counts: true,
          unit: unit ?? null,
          allowance: allowed.days,
          allowanceMinutes: allowed.minutes,
          stepsCountFrom:
            steps && steps.list.length > 0 ? steps.countFrom : null,
          carryOverDeficit: carryOver.deficitCarries,
          ...noOccasion,
          ...noRolling,
          ...noArrival,
          proRate,
          accrual,
          // By id, as they're read back, so the same ones write nothing.
          pausedBy: [...pausedBy].sort(),
          ...waitingPeriodSettingColumns(waitingPeriod),
        };
      },
      rolling: ({ unit, allowance, length, runs, proRate }) => {
        const allowed = storedAmount(unit ?? inherited, allowance);
        return {
          counts: false,
          unit: unit ?? null,
          allowance: null,
          allowanceMinutes: null,
          ...noYearlyColumns,
          ...noOccasion,
          rollingAllowance: allowed.days,
          rollingAllowanceMinutes: allowed.minutes,
          rollingLength: length.count,
          rollingLengthUnit: length.unit,
          rollingRuns: runs,
          ...noArrival,
          proRate,
          accrual: null,
          pausedBy: [],
          ...noWaitingPeriod,
        };
      },
      occasion: ({ unit, proRate, gives }) => {
        // Its Cases, where it lists any, are in `policy_type_cases`.
        const one = listsCases(gives) ? undefined : gives;
        const allowed = storedAmount(unit, one?.allowance ?? null);
        return {
          counts: false,
          unit,
          allowance: null,
          allowanceMinutes: null,
          ...noYearlyColumns,
          occasionByCase: one === undefined,
          occasionGives:
            one === undefined
              ? null
              : one.allowance === null
                ? "noFixedAmount"
                : "amount",
          occasionAllowance: allowed.days,
          occasionAllowanceMinutes: allowed.minutes,
          occasionDeadlineBy: one?.deadline?.by ?? null,
          occasionDeadlineCount: one?.deadline?.count ?? null,
          occasionDeadlineUnit: one?.deadline?.unit ?? null,
          occasionMostBlocks: one?.mostBlocks ?? null,
          ...noRolling,
          ...noArrival,
          proRate: proRate && !countsEveryDay(unit),
          accrual: null,
          pausedBy: [],
          ...noWaitingPeriod,
        };
      },
      arrival: (setting) => {
        const allowed = storedAmount(setting.unit, setting.allowance);
        const several = storedAmount(
          setting.unit,
          setting.allowance === null ? null : setting.allowanceForSeveral,
        );
        return {
          counts: false,
          unit: setting.unit,
          allowance: null,
          allowanceMinutes: null,
          ...noYearlyColumns,
          ...noOccasion,
          ...noRolling,
          arrivalAllowance: allowed.days,
          arrivalAllowanceMinutes: allowed.minutes,
          arrivalAllowanceSeveral: several.days,
          arrivalAllowanceSeveralMinutes: several.minutes,
          windowOpensWeeks: setting.window.opensWeeksBefore,
          windowCloses: setting.window.closes.count,
          windowClosesUnit: setting.window.closes.unit,
          mostBlocks: setting.mostBlocks,
          proRate: null,
          accrual: null,
          pausedBy: [],
          ...noWaitingPeriod,
        };
      },
    }),
  };
}

/** A `policy_types` row that withdraws its Type. */
export const withdrawnRow = {
  withdrawn: true,
  approval: null,
  backdating: null,
  backdatingDays: null,
  counts: null,
  unit: null,
  allowance: null,
  allowanceMinutes: null,
  ...noYearlyColumns,
  ...noOccasion,
  ...noRolling,
  ...noArrival,
  proRate: null,
  accrual: null,
  pausedBy: [],
  ...noWaitingPeriod,
};

/** A stored `numeric` as a number, or `null`. */
const numberOf = (value: string | null) =>
  value === null ? null : Number(value);

/**
 * The Types that protect a Type's days in `entry` (ADR 0085): none unless
 * it counts per Leave year.
 */
export const protectorsIn = (entry: PolicyEntry): readonly Protector[] =>
  entry === "withdrawn"
    ? []
    : byCounting(entry.counting, {
        none: () => [],
        leaveYear: ({ carryOver }) => carryOver.protectedBy,
        rolling: () => [],
        occasion: () => [],
        arrival: () => [],
      });

/**
 * The Types that pause a Type's Accrual in `entry` (ADR 0097): none
 * unless it counts per Leave year.
 */
export const pausersIn = (entry: PolicyEntry): readonly string[] =>
  entry === "withdrawn"
    ? []
    : byCounting(entry.counting, {
        none: () => [],
        leaveYear: ({ pausedBy = [] }) => pausedBy,
        rolling: () => [],
        occasion: () => [],
        arrival: () => [],
      });

/**
 * The Steps of a Type in `entry` (ADR 0105), in order of service: none
 * unless it counts per Leave year and lists any.
 */
export function stepsIn(entry: PolicyEntry): Steps | undefined {
  if (entry === "withdrawn" || entry.counting.per !== "leaveYear") {
    return undefined;
  }
  const { steps } = entry.counting;
  return steps && steps.list.length > 0
    ? { countFrom: steps.countFrom, list: inOrderOfService(steps.list) }
    : undefined;
}

/**
 * A Type's Steps in `entry` as `policy_type_steps` stores them, in its
 * unit, or `inherited`, the one the layers above come to.
 */
export const stepsStored = (entry: PolicyEntry, inherited: DayUnit = "days") =>
  entry === "withdrawn" || entry.counting.per !== "leaveYear"
    ? []
    : stepColumns(stepsIn(entry)?.list ?? [], entry.counting.unit ?? inherited);

/**
 * The Scheduling rules of a Type in `entry` (ADR 0099), in order: none
 * unless it counts per Leave year, and no notice tied to a Requirement
 * that isn't among them, which goes with its Requirement.
 */
export const schedulingRulesIn = (
  entry: PolicyEntry,
): readonly SchedulingRule[] =>
  entry === "withdrawn"
    ? []
    : byCounting(entry.counting, {
        none: () => [],
        leaveYear: ({ schedulingRules = [] }) =>
          withoutOrphanedNotice(schedulingRules),
        rolling: () => [],
        occasion: () => [],
        arrival: () => [],
      });

/**
 * A Type's Scheduling rules in `entry` as `policy_type_scheduling_rules`
 * stores them, each in its place from 0.
 */
export const schedulingRulesStored = (entry: PolicyEntry) =>
  schedulingRulesIn(entry).map((rule, position) => ({
    position,
    kind: rule.kind,
    length: String(rule.length.amount),
    lengthUnit: rule.length.unit,
    // A Limit's is the column's default: nothing knows it again yet.
    ...(isRequirement(rule) && { id: rule.id }),
    ...(isNotice(rule) && rule.tiedTo !== undefined && { tiedTo: rule.tiedTo }),
    ...(isRequirement(rule) &&
      rule.season && {
        seasonFromDay: rule.season.from.day,
        seasonFromMonth: rule.season.from.month,
        seasonToDay: rule.season.to.day,
        seasonToMonth: rule.season.to.month,
      }),
  }));

/**
 * A Type's Cases in `entry` (ADR 0103) as `policy_type_cases` stores them,
 * each in its place from 0: none unless it counts per Occasion by Case.
 */
export function casesStored(entry: PolicyEntry) {
  if (entry === "withdrawn" || entry.counting.per !== "occasion") return [];
  const { unit, gives } = entry.counting;
  return (casesOf(gives) ?? []).map(
    ({ name, allowance, deadline, mostBlocks }, position) => {
      const allowed = storedAmount(unit, allowance);
      return {
        position,
        name,
        unit,
        allowance: allowed.days,
        allowanceMinutes: allowed.minutes,
        deadlineBy: deadline?.by ?? null,
        deadlineCount: deadline?.count ?? null,
        deadlineUnit: deadline?.unit ?? null,
        mostBlocks,
      };
    },
  );
}

/**
 * What a Policy's Change holds of what an Occasion is given: its Deadline
 * and most Blocks only where it has them, so a Change of one with neither
 * reads as it did before there were any.
 */
const changedAmountOf = ({
  allowance,
  deadline,
  mostBlocks,
}: OccasionAmount) => ({
  allowance,
  ...(deadline && {
    deadline: { by: deadline.by, count: deadline.count, unit: deadline.unit },
  }),
  ...(mostBlocks !== null && { mostBlocks }),
});

/**
 * The Tiers of a Type's carry-over rule in `entry` as `policy_type_tiers`
 * stores them (ADR 0088), each cap in its row's unit as `storedSettings`
 * stores its amounts: none unless it counts per Leave year.
 */
export const tiersStored = (entry: PolicyEntry, inherited: DayUnit = "days") =>
  entry === "withdrawn"
    ? []
    : byCounting(entry.counting, {
        none: () => [],
        leaveYear: ({ unit, carryOver }) =>
          carryOver.tiers.map(({ cap, expiryMonths }, index) => {
            const stored = storedAmount(
              unit ?? inherited,
              cap === unlimited ? null : cap,
            );
            return {
              tier: (index + 1) as TierNumber,
              cap: stored.days,
              capMinutes: stored.minutes,
              noLimit: cap === unlimited,
              expiryMonths,
            };
          }),
        rolling: () => [],
        occasion: () => [],
        arrival: () => [],
      });

/**
 * What a Policy's Change holds of a Type it touched: `withdrawn`, the whole
 * set as `policy_types` keeps it, with its Steps as `steps` where it has
 * any, their Allowances in its unit, its protecting Types as
 * `protectedBy` and its Scheduling rules as `schedulingRules` where it has
 * any, its per-Occasion setting whole as `occasion`, its Cases in order
 * where it lists any, its Allowance in its unit, minutes in hours, its per-Rolling-period one as `rolling`, its
 * Allowance in hours as `allowanceMinutes`, as its unit may be left to the
 * layers above, or `null` when it sets nothing.
 */
export function changeValueOf(
  entry: PolicyEntry | undefined,
  inherited: DayUnit = "days",
) {
  if (entry === undefined) return null;
  if (entry === "withdrawn") return "withdrawn";
  const {
    approval,
    backdating,
    backdatingDays,
    counts,
    unit,
    allowance,
    allowanceMinutes,
    carryOverDeficit,
    arrivalAllowance,
    arrivalAllowanceMinutes,
    arrivalAllowanceSeveral,
    arrivalAllowanceSeveralMinutes,
    windowOpensWeeks,
    windowCloses,
    windowClosesUnit,
    mostBlocks,
    proRate,
    accrual,
    pausedBy,
  } = storedSettings(entry, inherited);
  const waitingPeriod =
    entry.counting.per === "leaveYear"
      ? (entry.counting.waitingPeriod ?? null)
      : null;
  const protectedBy = protectorsIn(entry);
  const schedulingRules = schedulingRulesIn(entry);
  const steps = stepsIn(entry);
  const tiers =
    entry.counting.per === "leaveYear"
      ? entry.counting.carryOver.tiers
      : undefined;
  // Its first Tier, as the old cap and expiry columns held it, which a
  // Change keeps doing, so Changes from before read the same (ADR 0088).
  const first = tiers?.[0];
  const { days: carryOverCap, minutes: carryOverCapMinutes } = storedAmount(
    (entry.counting.per === "leaveYear" && entry.counting.unit) || inherited,
    typeof first?.cap === "number" ? first.cap : null,
  );
  const carryOverExpiryMonths = first?.expiryMonths ?? null;
  const second = tiers?.[1];
  const secondTier = second && {
    ...second,
    ...storedAmount(
      entry.counting.unit ?? inherited,
      typeof second.cap === "number" ? second.cap : null,
    ),
  };
  // No limit as itself (ADR 0088).
  const noLimit = first?.cap === unlimited;
  // A Type counting in days, as every one did before a unit, reads as it
  // did then, its unit only where it sets one; one in hours has its
  // amounts in minutes.
  const inHours =
    unit === "hours" || (unit === null && counts && allowance === null);
  const perArrival = windowOpensWeeks !== null;
  const { counting } = entry;
  const occasion = counting.per === "occasion" ? counting : undefined;
  const rolling = counting.per === "rolling" ? counting : undefined;
  return {
    approval,
    backdating,
    backdatingDays,
    counts,
    ...(!perArrival && !occasion && !rolling && unit !== null && { unit }),
    allowance: numberOf(allowance),
    ...(inHours && counts && { allowanceMinutes }),
    // Only where it has any, so a Change of one with none reads as it did
    // before there were Steps.
    ...(steps && {
      steps: {
        countFrom: steps.countFrom,
        list: steps.list.map(({ months, allowance }) => ({
          months,
          ...(inHours ? { allowanceMinutes: allowance } : { allowance }),
        })),
      },
    }),
    carryOverCap: noLimit ? unlimited : numberOf(carryOverCap),
    ...(inHours &&
      counts && {
        carryOverCapMinutes: noLimit ? unlimited : carryOverCapMinutes,
      }),
    carryOverExpiryMonths,
    carryOverDeficit,
    // Only a rule with two Tiers has it, so a Change of one with one
    // reads as it did before there were Tiers (ADR 0088).
    ...(secondTier && {
      carryOverSecondTier: {
        cap:
          secondTier.cap === unlimited ? unlimited : numberOf(secondTier.days),
        ...(inHours && {
          capMinutes:
            secondTier.cap === unlimited ? unlimited : secondTier.minutes,
        }),
        expiryMonths: secondTier.expiryMonths,
      },
    }),
    // Only a Type counted per Arrival has these, so a Change of any other
    // reads as it did before there were any.
    ...(!perArrival
      ? {}
      : {
          // As Changes have held it from before there were hours.
          arrivalUnit: unit === "weeks" ? "weeks" : "days",
          arrivalAllowance: numberOf(arrivalAllowance),
          arrivalAllowanceForSeveral: numberOf(arrivalAllowanceSeveral),
          ...(inHours && {
            arrivalAllowanceMinutes,
            arrivalAllowanceForSeveralMinutes: arrivalAllowanceSeveralMinutes,
          }),
          windowOpensWeeks,
          windowCloses,
          windowClosesUnit,
          mostBlocks,
        }),
    ...(occasion && {
      occasion: {
        unit: occasion.unit,
        proRate,
        gives: listsCases(occasion.gives)
          ? {
              cases: occasion.gives.cases.map((one) => ({
                name: one.name,
                ...changedAmountOf(one),
              })),
            }
          : changedAmountOf(occasion.gives),
      },
    }),
    ...(rolling && {
      rolling: {
        ...(rolling.unit && { unit: rolling.unit }),
        ...((rolling.unit ?? inherited) === "hours"
          ? { allowanceMinutes: rolling.allowance }
          : { allowance: rolling.allowance }),
        length: { count: rolling.length.count, unit: rolling.length.unit },
        runs: rolling.runs,
        proRate: rolling.proRate,
      },
    }),
    // Only where it says, so a Change of one that leaves it reads as it
    // did before there was a Pro-rate setting.
    ...(!occasion && !rolling && proRate !== null && { proRate }),
    ...(accrual !== null && { accrual }),
    // Only where it lists any, so a Change of one that lists none reads as
    // it did before there was a Paused by setting.
    ...(pausedBy.length > 0 && { pausedBy }),
    ...(waitingPeriod !== null && { waitingPeriod }),
    ...(protectedBy.length > 0 && {
      // By id, as they're read back, so the same ones write nothing.
      protectedBy: protectedBy
        .map(({ typeId, expiryMonths }) => ({ typeId, expiryMonths }))
        .sort((a, b) => (a.typeId < b.typeId ? -1 : 1)),
    }),
    // Only where it has any, so a Change of one with none reads as it did
    // before there were Scheduling rules.
    ...(schedulingRules.length > 0 && {
      schedulingRules: schedulingRules.map((rule) => ({
        kind: rule.kind,
        ...(isRequirement(rule) && { id: rule.id }),
        length: { amount: rule.length.amount, unit: rule.length.unit },
        ...(isRequirement(rule) && rule.season && { season: rule.season }),
        ...(isNotice(rule) &&
          rule.tiedTo !== undefined && { tiedTo: rule.tiedTo }),
      })),
    }),
  };
}

/** The fields every Policy Change compares, beside the Types it touched. */
export const policyChangeFields = ({
  id,
  version,
  country,
  accountId,
  leaveYearMonth,
  leaveYearDay,
  leaveYearMonthsAfterStart,
  holidays,
  holidaysTypeId,
  timesheet,
  timesheetFrom,
  standardDayMinutes,
  fullTimeWeekDays,
  fullTimeWeekMinutes,
  removed,
}: PolicyRow) => ({
  id,
  version,
  country,
  accountId,
  // Whole, whichever kind it is. One from before there were two kinds holds
  // a `leaveYearDay` and a `leaveYearMonth`.
  leaveYear: leaveYearIn({
    leaveYearMonth,
    leaveYearDay,
    leaveYearMonthsAfterStart,
  }),
  holidays: holidaysOf({ holidays, holidaysTypeId }),
  timesheet: timesheetOf({ timesheet, timesheetFrom }),
  standardDay: standardDayMinutes,
  // Only where it's set, so a Change that leaves it reads as it did before.
  ...(fullTimeWeekDays !== null && {
    fullTimeWeek: { days: fullTimeWeekDays, minutes: fullTimeWeekMinutes },
  }),
  removed,
});

/** The columns every write stamps: when, by `author`, and a version on. */
export const updatedByOf = (author: Author) => ({
  updatedAt: sql<Date>`now()`,
  updatedBy: author,
  version: sql<number>`version + 1`,
});

/** The Policy with `id` as its page shows it, read in `trx`. */
export async function readPolicy(trx: Kysely<DB>, id: string): Promise<Policy> {
  const row = await trx
    .selectFrom("policies")
    .select(policyColumns)
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  const types = await trx
    .selectFrom("policyTypes")
    .selectAll()
    .where("policyId", "=", id)
    .execute();
  const protectors = await trx
    .selectFrom("policyTypeProtectors")
    .selectAll()
    .where("policyId", "=", id)
    .execute();
  const tiers = await trx
    .selectFrom("policyTypeTiers")
    .selectAll()
    .where("policyId", "=", id)
    .execute();
  const rules = await trx
    .selectFrom("policyTypeSchedulingRules")
    .selectAll()
    .where("policyId", "=", id)
    .execute();
  const cases = await trx
    .selectFrom("policyTypeCases")
    .selectAll()
    .where("policyId", "=", id)
    .execute();
  const steps = await trx
    .selectFrom("policyTypeSteps")
    .selectAll()
    .where("policyId", "=", id)
    .execute();
  return policyOf(row, types, protectors, tiers, rules, cases, steps);
}

/**
 * The Policy with `id`'s row, locked until `trx` ends, or none if there's
 * no such Policy in use: a removed one is written to only by adding it
 * again.
 */
export const lockedPolicy = (trx: Transaction<DB>, id: string) =>
  ulid.test(id)
    ? trx
        .selectFrom("policies")
        .select(policyColumns)
        .where("id", "=", id)
        .where("removed", "=", false)
        .forUpdate()
        .executeTakeFirst()
    : Promise.resolve(undefined);

/** What the Policy with `policyId` says of the Type with `typeId`, in `trx`. */
export const entryIn = async (
  trx: Transaction<DB>,
  policyId: string,
  typeId: string,
) => {
  const row = await trx
    .selectFrom("policyTypes")
    .selectAll()
    .where("policyId", "=", policyId)
    .where("typeId", "=", typeId)
    .executeTakeFirst();
  if (!row) return undefined;
  const protectors = await trx
    .selectFrom("policyTypeProtectors")
    .selectAll()
    .where("policyId", "=", policyId)
    .where("typeId", "=", typeId)
    .execute();
  const tiers = await trx
    .selectFrom("policyTypeTiers")
    .selectAll()
    .where("policyId", "=", policyId)
    .where("typeId", "=", typeId)
    .execute();
  const rules = await trx
    .selectFrom("policyTypeSchedulingRules")
    .selectAll()
    .where("policyId", "=", policyId)
    .where("typeId", "=", typeId)
    .execute();
  const cases = await trx
    .selectFrom("policyTypeCases")
    .selectAll()
    .where("policyId", "=", policyId)
    .where("typeId", "=", typeId)
    .execute();
  const steps = await trx
    .selectFrom("policyTypeSteps")
    .selectAll()
    .where("policyId", "=", policyId)
    .where("typeId", "=", typeId)
    .execute();
  return entryOf(row, protectors, tiers, rules, cases, steps);
};

/** Whether each of `protectors` is a Type, Archived or not, read in `trx`. */
export async function allTypes(
  trx: Transaction<DB>,
  protectors: readonly Protector[],
) {
  const ids = protectors.map(({ typeId }) => typeId);
  if (ids.length === 0) return true;
  if (!ids.every((id) => ulid.test(id))) return false;
  const found = await trx
    .selectFrom("types")
    .select("id")
    .where("id", "in", ids)
    .execute();
  return found.length === new Set(ids).size;
}
