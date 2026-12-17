// Fixing a Leave year when it ends (ADR 0073): the System makes a
// Carry-over for each Worker's Leave year that ended and each Type that
// counts, by the rule and Allowance of their Effective Policy that day,
// and the year's Floating Holidays where their Holidays float into it
// (ADR 0078), with its "added" Change by System. The job's handler, the Isolation
// script and the seed all make them by `makeCarryOvers`.
import { newId, SYSTEM } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import { addChange } from "@poc/history";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { balancesOf, entitlementOf, proRatedRule } from "../lib/balances.ts";
import {
  type CarryOver,
  isTierPart,
  type ProtectedPart,
  partsTotalOf,
  protectedTotalOf,
} from "../lib/carry-overs.ts";
import { addDays } from "../lib/days.ts";
import {
  effectivePolicy,
  type EffectivePolicy,
  proRateByOf,
} from "../lib/effective-policy.ts";
import { floatingHolidaysCount, floatingOf } from "../lib/floating-holidays.ts";
import { leaveYearBounds, leaveYearOn } from "../lib/leave-year.ts";
import {
  type AverageDayOn,
  averageWorkingDays,
} from "../lib/average-working-day.ts";
import {
  byCounting,
  type Cap,
  type DayUnit,
  type Type,
} from "../lib/policies.ts";
import { fillCarryOver } from "../lib/protected-days.ts";
import { standardDayMinutes } from "../lib/working-days.ts";
import { readAdjustments } from "./entitlements.server.ts";
import { readHeldHolidays } from "./held-holidays.server.ts";
import { readPatterns } from "./held-patterns.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import {
  coveredBy,
  coveringOf,
  partKeyOf,
  passingOf,
  readParts,
  type StoredPart,
  writeParts,
} from "./protected-days.server.ts";
import {
  capFromOldColumns,
  oldColumnsCap,
  readTierParts,
  type TierPart,
  writeTierParts,
} from "./tier-parts.server.ts";
import { calendarFor, lockWorker } from "./time-off-core.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";
import { dayInUnit } from "../lib/units.ts";

/** The kind of record a Carry-over's History is of (ADR 0027). */
export const carryOverRecord = "carry-over";

/**
 * What the Carry-over job reads Policies and Time off with: making and
 * reminding Carry-overs announces nothing through it (a reminder goes
 * through the outbox).
 */
export const announcesNothing: Publisher<TimeEvent> = {
  publish: () =>
    Promise.reject(new Error("The Carry-over job announces nothing here")),
};

/**
 * Runs `step` on each of `items` in order, each in its own transaction on
 * `db`, resolving to the sum of what they resolve to. One's failure is
 * logged with `failure(item)` and the rest carry on; then, if any failed,
 * it rejects with `summary(failed, done)`, so that the run shows.
 */
export async function eachApart<T>(
  db: Kysely<DB>,
  items: readonly T[],
  step: (trx: Transaction<DB>, item: T) => Promise<number>,
  words: {
    failure: (item: T) => string;
    summary: (failed: number, done: number) => string;
  },
): Promise<number> {
  let done = 0;
  let failed = 0;
  for (const item of items) {
    try {
      done += await db.transaction().execute((trx) => step(trx, item));
    } catch (error) {
      console.error(words.failure(item), error);
      failed += 1;
    }
  }
  if (failed > 0) throw new Error(words.summary(failed, done));
  return done;
}

/** The columns a Carry-over is read with. */
const carryOverColumns = [
  "id",
  "workerId",
  "typeId",
  "yearFirstDay",
  "yearLastDay",
  "anchor",
  "cap",
  "expiryMonths",
  "deficitCarries",
  "allowance",
  "floatingHolidays",
  "leftOver",
  "days",
  "protectedDays",
  "unit",
  "capMinutes",
  "allowanceMinutes",
  "leftOverMinutes",
  "minutes",
  "protectedMinutes",
] as const;

/** A Carry-over's row, as `carryOverColumns` reads it. */
interface CarryOverRow {
  id: string;
  workerId: string;
  typeId: string;
  yearFirstDay: string;
  yearLastDay: string;
  anchor: string;
  cap: string | null;
  expiryMonths: number | null;
  deficitCarries: boolean;
  allowance: string | null;
  floatingHolidays: number | null;
  leftOver: string | null;
  days: string | null;
  protectedDays: string | null;
  unit: string;
  capMinutes: number | null;
  allowanceMinutes: number | null;
  leftOverMinutes: number | null;
  minutes: number | null;
  protectedMinutes: number | null;
}

/** A Carry-over's amounts, in the unit it was fixed in. */
interface Amounts {
  cap: Cap;
  allowance: number;
  leftOver: number;
  days: number;
  protectedDays: number;
}

/** A row's amounts in its unit: in hours, its minutes columns. */
const amountsOf = (row: CarryOverRow): Amounts & { unit: DayUnit } =>
  row.unit === "hours"
    ? {
        unit: "hours",
        cap: capFromOldColumns(row.capMinutes, "hours"),
        allowance: row.allowanceMinutes!,
        leftOver: row.leftOverMinutes!,
        days: row.minutes!,
        protectedDays: row.protectedMinutes!,
      }
    : {
        unit: "days",
        cap: capFromOldColumns(
          row.cap === null ? null : Number(row.cap),
          "days",
        ),
        allowance: Number(row.allowance),
        leftOver: Number(row.leftOver),
        days: Number(row.days),
        protectedDays: Number(row.protectedDays),
      };

/**
 * The columns that hold `amounts` in `unit`, the other unit's null: those
 * given, so an update sets only what it changes.
 */
function columnsOf(unit: DayUnit, amounts: Partial<Amounts>) {
  const inHours = unit === "hours";
  const pick = (value: number | null | undefined, inThisUnit: boolean) =>
    value === undefined ? undefined : inThisUnit ? value : null;
  const cap =
    amounts.cap === undefined ? undefined : oldColumnsCap(amounts.cap, unit);
  const columns = {
    cap: pick(cap, !inHours),
    allowance: pick(amounts.allowance, !inHours),
    leftOver: pick(amounts.leftOver, !inHours),
    days: pick(amounts.days, !inHours),
    protectedDays: pick(amounts.protectedDays, !inHours),
    capMinutes: pick(cap, inHours),
    allowanceMinutes: pick(amounts.allowance, inHours),
    leftOverMinutes: pick(amounts.leftOver, inHours),
    minutes: pick(amounts.days, inHours),
    protectedMinutes: pick(amounts.protectedDays, inHours),
  };
  return Object.fromEntries(
    Object.entries(columns).filter(([, value]) => value !== undefined),
  ) as { [K in keyof typeof columns]?: number | null };
}

/**
 * A Carry-over, with whose it is, from its row, its Protected days'
 * `parts` and its `tierParts` (ADR 0088): its rule's protecting Types are
 * its newly Protected parts', its Tiers its Tier parts', its days carried
 * what its first Tier part holds, or the deficit its row does, and a
 * second Tier part's days a part after its Protected days.
 */
const carryOverOf = (
  row: CarryOverRow,
  parts: readonly ProtectedPart[] | undefined,
  tierParts: readonly TierPart[],
): CarryOver & { workerId: string } => {
  const amounts = amountsOf(row);
  const tier = tierParts.find(({ tier }) => tier === 1)!;
  const second = tierParts.find(({ tier }) => tier === 2);
  return {
    id: row.id,
    workerId: row.workerId,
    typeId: row.typeId,
    yearFirstDay: row.yearFirstDay,
    yearLastDay: row.yearLastDay,
    anchor: row.anchor,
    ...(amounts.unit === "hours" ? { unit: amounts.unit } : {}),
    rule: {
      cap: tier.cap,
      expiryMonths: tier.expiryMonths,
      ...(second && {
        secondTier: { cap: second.cap, expiryMonths: second.expiryMonths },
      }),
      deficitCarries: row.deficitCarries,
      protectedBy: (parts ?? [])
        .flatMap(({ passing, protectorTypeId, expiryMonths }) =>
          passing || protectorTypeId === null
            ? []
            : [{ typeId: protectorTypeId, expiryMonths }],
        )
        .sort((a, b) =>
          a.typeId < b.typeId ? -1 : a.typeId > b.typeId ? 1 : 0,
        ),
    },
    allowance: amounts.allowance,
    ...floatingHolidaysOf(row),
    leftOver: amounts.leftOver,
    days: amounts.days < 0 ? amounts.days : tier.days,
    ...(tier.remindedAt === null ? {} : { remindedAt: tier.remindedAt }),
    ...partsOf([
      ...(parts ?? []).map(partOf),
      ...(second ? [secondPartOf(second)] : []),
    ]),
  };
};

/** A Carry-over's parts beyond its first Tier, where it has any. */
const partsOf = (parts: readonly ProtectedPart[]) =>
  parts.length > 0 ? { protectedDays: parts } : {};

/** A second Tier's part as a Carry-over holds it, beside its Protected days. */
const secondPartOf = (part: TierPart): ProtectedPart => ({
  protectorTypeId: null,
  protectorName: null,
  passing: false,
  expiryMonths: part.expiryMonths,
  useBy: part.useBy,
  days: part.days,
  remindedAt: part.remindedAt,
  tier: 2,
});

/** A part as a Carry-over holds it, without where it's stored. */
const partOf = (part: ProtectedPart): ProtectedPart => ({
  protectorTypeId: part.protectorTypeId,
  protectorName: part.protectorName,
  ...(part.carriedFrom === undefined ? {} : { carriedFrom: part.carriedFrom }),
  passing: part.passing,
  expiryMonths: part.expiryMonths,
  useBy: part.useBy,
  ...(part.covered === undefined
    ? {}
    : { covered: part.covered, coveredInWeeks: part.coveredInWeeks ?? 0 }),
  days: part.days,
  remindedAt: part.remindedAt,
});

/**
 * A Carry-over's Floating Holidays, from its row: none where it holds
 * null, its Type's Holidays Fixed or it was made before they could float.
 */
const floatingHolidaysOf = ({
  floatingHolidays,
}: Pick<CarryOverRow, "floatingHolidays">) =>
  floatingHolidays === null ? {} : { floatingHolidays };

/**
 * Every Carry-over of the Workers with `workerIds` on `db`, of every Type
 * and Leave year, oldest Leave year first: what their Entitlements add,
 * and what a closed Leave year reads its Allowance from.
 */
export async function readCarryOvers(
  db: Kysely<DB>,
  workerIds: readonly string[],
): Promise<(CarryOver & { workerId: string })[]> {
  if (workerIds.length === 0) return [];
  const rows = await db
    .selectFrom("carryOvers")
    .select(carryOverColumns)
    .where("workerId", "=", sql<string>`any(${[...workerIds]}::text[])`)
    .orderBy("anchor")
    .orderBy("typeId")
    .execute();
  const ids = rows.map(({ id }) => id);
  const [parts, tierParts] = await Promise.all([
    readParts(db, ids),
    readTierParts(db, ids),
  ]);
  return rows.map((row) =>
    carryOverOf(row, parts.get(row.id), tierParts.get(row.id)!),
  );
}

/**
 * The Standard day of the Worker with `workerId`, as their Effective
 * Policy sets it on `today`, and their average working day on each date,
 * by it and their Working patterns.
 */
export async function averageDaysOf(
  on: Kysely<DB>,
  workerId: string,
  today: string,
): Promise<{ standardDay: number; averageOn: AverageDayOn }> {
  const calendar = await calendarFor(on, workerId, today, today);
  const standardDay = calendar?.standardDay ?? standardDayMinutes;
  return {
    standardDay,
    averageOn: averageWorkingDays(calendar?.patterns ?? [], standardDay),
  };
}

/** A Worker in use, as making their Carry-overs reads them. */
interface ClosingWorker {
  id: string;
  country: string;
  accountId: string | null;
  accountArchived: boolean;
  startDate: string;
  leavingDate: string | null;
}

/**
 * Makes the missing Carry-overs on `today`: for each Worker in use, of
 * their most recently ended Leave year by their Effective Policy today,
 * provided it ended on or after go-live and they're employed on its
 * anchor, the first day of the next, one for every Type that counts in
 * that Policy, even when nothing carries. Each holds the year's bounds,
 * its anchor, the rule and Allowance of the Policy, the year's Floating
 * Holidays where the Policy floats them into its Type, what was left (the
 * year's Balance, Requested Leave counted as used) and the days carried
 * (`carriedOf`). It only ever adds one that's missing, never changing
 * one there is, so running it again changes nothing. Each Worker's are
 * made in their own transaction under their lock (ADR 0067), each with
 * its "added" Change by System; none is announced. Resolves to how many
 * it made. A Worker's failure is logged and the rest carry on; then it
 * rejects, saying how many Workers' failed, so that the run shows.
 */
export async function makeCarryOvers(
  db: Kysely<DB>,
  today: string,
): Promise<number> {
  const policies = createPoliciesData(db, SYSTEM, announcesNothing);
  const [{ goLive }, inUse, types, workers] = await Promise.all([
    db.selectFrom("carryOverGoLive").select("goLive").executeTakeFirstOrThrow(),
    policies.policiesInUse(),
    policies.listTypes(),
    db
      .selectFrom("workerCopies")
      .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
      .select((eb) => [
        "workerCopies.id",
        "workerCopies.country",
        "workerCopies.accountId",
        "workerCopies.startDate",
        "workerCopies.leavingDate",
        eb.fn
          .coalesce("accountCopies.archived", eb.val(false))
          .as("accountArchived"),
      ])
      .where("workerCopies.archived", "=", false)
      .orderBy("workerCopies.id")
      .execute(),
  ]);
  const due: {
    worker: ClosingWorker;
    policy: EffectivePolicy;
    year: number;
  }[] = [];
  for (const worker of workers) {
    const policy = effectivePolicy({
      policies: inUse,
      types,
      worker,
      accountArchived: worker.accountArchived,
    });
    const year = leaveYearOn(policy.leaveYear, today) - 1;
    const bounds = leaveYearBounds(policy.leaveYear, year);
    const anchor = addDays(bounds.end, 1);
    if (bounds.end < goLive) continue;
    if (worker.startDate > anchor) continue;
    if (worker.leavingDate !== null && worker.leavingDate < anchor) continue;
    const carrying = policy.types.filter(({ settings }) =>
      byCounting(settings.counting, {
        none: () => false,
        leaveYear: () => true,
        arrival: () => false,
      }),
    );
    const there = await db
      .selectFrom("carryOvers")
      .select("typeId")
      .where("workerId", "=", worker.id)
      .where("anchor", "=", anchor)
      .execute();
    const has = new Set(there.map(({ typeId }) => typeId));
    if (carrying.every(({ type }) => has.has(type.id))) continue;
    due.push({ worker, policy, year });
  }
  return eachApart(
    db,
    due,
    (trx, { worker, policy, year }) =>
      makeWorkerCarryOvers(trx, worker, policy, year, today, types),
    {
      failure: ({ worker }) =>
        `Couldn't make the Carry-overs of Worker ${worker.id}`,
      summary: (failed, made) =>
        `Couldn't make the Carry-overs of ${failed} Worker${failed === 1 ? "" : "s"}, after making ${made} for the rest: the next run makes them.`,
    },
  );
}

/**
 * Makes the Worker's missing Carry-overs out of their Leave year starting
 * in `year`, by `policy`, in `trx` under their lock: resolves to how many.
 */
async function makeWorkerCarryOvers(
  trx: Transaction<DB>,
  worker: ClosingWorker,
  policy: EffectivePolicy,
  year: number,
  today: string,
  types: readonly Pick<Type, "id" | "name">[],
): Promise<number> {
  await lockWorker(trx, worker.id);
  const bounds = leaveYearBounds(policy.leaveYear, year);
  const reads = createTimeOffReads(trx, SYSTEM, announcesNothing);
  const [days, adjustments, carryOvers, held, patterns] = await Promise.all([
    reads.standingDays(worker.id, bounds.start, bounds.end, today),
    readAdjustments(trx, [worker.id]),
    readCarryOvers(trx, [worker.id]),
    readHeldHolidays(trx, [worker.id]),
    readPatterns(trx, [worker.id]),
  ]);
  const holidays = held.get(worker.id);
  const floatingInto = holidays && floatingOf(policy, holidays);
  const balances = balancesOf({
    leaveYear: policy.leaveYear,
    types: policy.types,
    year,
    startDate: worker.startDate,
    leavingDate: worker.leavingDate,
    days,
    today,
    adjustments,
    carryOvers,
    floatingInto,
    standardDay: policy.standardDay.minutes,
    ...(holidays
      ? proRateByOf(policy, { workingWeek: holidays.workingWeek, patterns })
      : { patterns }),
  });
  const protectorIds = [
    ...new Set(
      policy.types.flatMap(({ settings }) =>
        byCounting(settings.counting, {
          none: () => [],
          leaveYear: ({ carryOver }) =>
            carryOver.protectedBy.map(({ typeId }) => typeId),
          arrival: () => [],
        }),
      ),
    ),
  ];
  const covered = await coveredBy(trx, {
    workerId: worker.id,
    bounds,
    typeIds: protectorIds,
    days,
  });
  const nameOf = (typeId: string) =>
    types.find(({ id }) => id === typeId)?.name ?? typeId;
  let made = 0;
  for (const { type, settings } of policy.types) {
    const balance = balances.find((balance) => balance.type.id === type.id);
    const counting = byCounting(settings.counting, {
      none: () => undefined,
      leaveYear: (perYear) => perYear,
      arrival: () => undefined,
    });
    if (!balance || !counting) continue;
    const rule = counting.carryOver;
    const anchor = addDays(bounds.end, 1);
    const filled = fillCarryOver({
      left: balance.left,
      // Its cap pro-rated by the year's whole pro-rating figure, as its
      // Allowance was (ADR 0088); the rule stored whole.
      rule: proRatedRule(rule, balance.entitlement, balance.unit),
      anchor,
      employed: true,
      passing: passingOf(
        balance.entitlement.carryOvers ?? [],
        balance.entitlement,
        bounds,
      ),
      protectors: coveringOf(rule.protectedBy, nameOf, covered, balance.unit),
    });
    const { parts: filledParts, second } = tiersApart(filled.parts);
    const row = await trx
      .insertInto("carryOvers")
      .values({
        id: newId(),
        workerId: worker.id,
        typeId: type.id,
        yearFirstDay: bounds.start,
        yearLastDay: bounds.end,
        anchor,
        expiryMonths: rule.expiryMonths,
        deficitCarries: rule.deficitCarries,
        capsProRatedPartYear: true,
        // A count of Holidays, in either unit.
        floatingHolidays:
          balance.unit === "hours" && floatingInto?.typeId === type.id
            ? floatingHolidaysCount(floatingInto.held, bounds, worker)
            : (balance.entitlement.floatingHolidays ?? null),
        unit: balance.unit,
        ...columnsOf(balance.unit, {
          cap: rule.cap,
          allowance: counting.allowance,
          leftOver: balance.left,
          days: filled.days,
          protectedDays: partsTotalOf(filledParts),
        }),
      })
      .onConflict((oc) =>
        oc.columns(["workerId", "typeId", "anchor"]).doNothing(),
      )
      .returning([...carryOverColumns, "version"])
      .executeTakeFirst();
    if (!row) continue;
    const parts = await writeParts(trx, row, balance.unit, filledParts);
    const tierParts = await writeTierParts(trx, row.id, {
      unit: balance.unit,
      rule,
      anchor,
      days: filled.days,
      second,
    });
    await addChange(trx, {
      record: carryOverRecord,
      kind: "added",
      by: SYSTEM,
      before: null,
      after: changeFieldsOf(row, parts, tierParts),
    });
    made += 1;
  }
  return made;
}

/**
 * `parts` as filled, apart from a second Tier's, and the days that kept:
 * stored in its own Tier part, not with the Protected days.
 */
const tiersApart = (parts: readonly ProtectedPart[]) => ({
  parts: parts.filter((part) => !isTierPart(part)),
  second: partsTotalOf(parts.filter(isTierPart)),
});

/**
 * Whether `filled` parts are what's `stored`: each the same days and
 * Working days covered, and no other stored part keeping any.
 */
function sameParts(
  filled: readonly ProtectedPart[],
  stored: readonly StoredPart[],
): boolean {
  const there = new Map(stored.map((part) => [partKeyOf(part), part]));
  for (const part of filled) {
    const was = there.get(partKeyOf(part));
    there.delete(partKeyOf(part));
    if (!was) {
      if (part.passing && part.days === 0) continue;
      return false;
    }
    if (
      was.days !== part.days ||
      was.covered !== part.covered ||
      was.coveredInWeeks !== part.coveredInWeeks
    ) {
      return false;
    }
  }
  return [...there.values()].every(({ days }) => days === 0);
}

/**
 * A Carry-over's fields as its History holds them, with its Protected
 * days' `parts` only where it has some, and its second Tier's part only
 * where its rule has one (`tierParts`), so Changes from before keep their
 * shape.
 */
const changeFieldsOf = (
  row: CarryOverRow & { version: number },
  parts: readonly ProtectedPart[] = [],
  tierParts: readonly TierPart[] = [],
) => {
  const second = tierParts.find(({ tier }) => tier === 2);
  const amounts = amountsOf(row);
  return {
    id: row.id,
    version: row.version,
    workerId: row.workerId,
    typeId: row.typeId,
    yearFirstDay: row.yearFirstDay,
    yearLastDay: row.yearLastDay,
    anchor: row.anchor,
    ...(amounts.unit === "hours" ? { unit: amounts.unit } : {}),
    cap: amounts.cap,
    expiryMonths: row.expiryMonths,
    deficitCarries: row.deficitCarries,
    allowance: amounts.allowance,
    ...floatingHolidaysOf(row),
    leftOver: amounts.leftOver,
    days: amounts.days,
    // Only with a second Tier, so Changes from before keep their shape.
    ...(second && {
      secondTier: {
        cap: second.cap,
        expiryMonths: second.expiryMonths,
        useBy: second.useBy,
        days: second.days,
      },
    }),
    ...(parts.length > 0
      ? {
          protectedDays: parts.map((part) => ({
            protectorTypeId: part.protectorTypeId,
            passing: part.passing,
            useBy: part.useBy,
            ...(part.passing ? { carriedFrom: part.carriedFrom } : {}),
            ...(part.covered === undefined ? {} : { covered: part.covered }),
            days: part.days,
          })),
        }
      : {}),
  };
};

/**
 * The causes System gives for fixing a Carry-over again, as its Changes'
 * `reason`: a fixed list, worded for the History (ADR 0073).
 */
export const carryOverCauses = {
  timeOffChanged: "Time off in the year changed",
  startDateChanged: "Start date changed",
  leavingDateChanged: "Leaving date changed",
  carryOverChanged: "Carry-over into the year changed",
  workingPatternChanged: "Working pattern changed",
} as const;

/** A cause System gives for fixing a Carry-over again. */
export type CarryOverCause =
  (typeof carryOverCauses)[keyof typeof carryOverCauses];

/**
 * Fixes again, in `trx`, the Carry-overs of the Worker with `workerId`
 * whose closed Leave year overlaps `from` to `to`, inclusive, because of
 * `cause`, then on down the chain: a later one whose Leave year the days
 * carried of a fixed one count in, for "Carry-over into the year changed",
 * until nothing changes. Each is fixed by its stored bounds, Allowance,
 * Floating Holidays and rule, never today's Policy, the Allowance pro-rated
 * by the Worker's Start date and Leaving date as their Copy holds them now.
 * For a changed Start date or Leaving date, one whose Floating Holidays
 * were stored Floating counts them again, between the dates as they are
 * now, from the Holidays the Copies hold now (ADR 0078). What was left
 * is its year's Balance (Requested Leave counted as used, Open Absence
 * counted to `today`, the Lapse of what was carried into it taken off), and
 * the days carried its carry sum, or nothing when the Worker is no longer
 * employed on its anchor day. One whose
 * figures change sets `fixed_at` and adds an Edited Change by System, with
 * the cause as its reason; one that comes out the same is left alone.
 * Nothing is announced. Call it in the write's transaction, under the
 * Worker's lock (`lockWorker`). Resolves to how many it changed.
 */
export async function fixCarryOversAgain(
  trx: Transaction<DB>,
  {
    workerId,
    from,
    to,
    cause,
    today,
  }: {
    workerId: string;
    from: string;
    to: string;
    cause: CarryOverCause;
    today: string;
  },
): Promise<number> {
  const rows = await trx
    .selectFrom("carryOvers")
    .select([...carryOverColumns, "version", "capsProRatedPartYear"])
    .where("workerId", "=", workerId)
    .orderBy("anchor")
    .orderBy("typeId")
    .execute();
  const touched = (row: CarryOverRow) =>
    row.yearFirstDay <= to && row.yearLastDay >= from;
  if (!rows.some(touched)) return 0;
  const employment = await trx
    .selectFrom("workerCopies")
    .select(["startDate", "leavingDate"])
    .where("id", "=", workerId)
    .executeTakeFirst();
  if (!employment) return 0;
  const reads = createTimeOffReads(trx, SYSTEM, announcesNothing);
  const [days, adjustments, held, found, { standardDay, averageOn }] =
    await Promise.all([
      reads.standingDays(
        workerId,
        rows.map(({ yearFirstDay }) => yearFirstDay).sort()[0]!,
        rows
          .map(({ yearLastDay }) => yearLastDay)
          .sort()
          .at(-1)!,
        today,
      ),
      readAdjustments(trx, [workerId]),
      readHeldHolidays(trx, [workerId]),
      reads.workerPolicy(workerId),
      averageDaysOf(trx, workerId, today),
    ]);
  const ids = rows.map(({ id }) => id);
  const [stored, storedTiers] = await Promise.all([
    readParts(trx, ids),
    readTierParts(trx, ids),
  ]);
  const carryOvers = rows.map((row) =>
    carryOverOf(row, stored.get(row.id), storedTiers.get(row.id)!),
  );
  const recounting =
    cause === carryOverCauses.startDateChanged ||
    cause === carryOverCauses.leavingDateChanged;
  const holidays = held.get(workerId);
  // What each Type's Allowance is pro-rated by, as today's Policy says
  // (ADR 0069): its Working patterns and Full-time week, where it pro-rates.
  const proRateByFor = (typeId: string) => {
    const counting = found?.policy.types.find(({ type }) => type.id === typeId)
      ?.settings.counting;
    return found &&
      holidays &&
      counting?.per === "leaveYear" &&
      counting.proRate !== false
      ? proRateByOf(found.policy, holidays)
      : undefined;
  };
  const changedIds = new Set<string>();
  let fixed = 0;
  for (const [index, row] of rows.entries()) {
    const was = carryOvers[index]!;
    const bounds = { start: was.yearFirstDay, end: was.yearLastDay };
    const ofType = carryOvers.filter(({ typeId }) => typeId === was.typeId);
    const carriedIn = ofType.some(
      (other) =>
        changedIds.has(other.id) &&
        other.anchor >= bounds.start &&
        other.anchor <= bounds.end,
    );
    const why = touched(row)
      ? cause
      : carriedIn
        ? carryOverCauses.carryOverChanged
        : undefined;
    if (why === undefined) continue;
    // Counted again only for the dates that bound them, and only where
    // they were stored Floating.
    const floatingHolidays =
      why === cause && recounting && was.floatingHolidays !== undefined
        ? holidays
          ? floatingHolidaysCount(holidays, bounds, employment)
          : 0
        : was.floatingHolidays;
    const fixing = {
      ...was,
      ...(floatingHolidays === undefined ? {} : { floatingHolidays }),
    };
    // Fixed again in the unit it was fixed in, each day as that counts it.
    const unit = was.unit ?? "days";
    const inYear = days
      .filter(
        (day) =>
          day.typeId === was.typeId &&
          day.date >= bounds.start &&
          day.date <= bounds.end,
      )
      .map(dayInUnit(unit));
    // Less the Lapse of what was carried into it, as `balancesOf` counts
    // it when the Carry-over is first made.
    const proRateBy = proRateByFor(was.typeId);
    const entitlement = entitlementOf({
      allowance: was.allowance,
      bounds,
      employment,
      adjustments: adjustments.filter(({ typeId }) => typeId === was.typeId),
      carryOvers: ofType.map((carryOver) =>
        carryOver.id === was.id ? fixing : carryOver,
      ),
      use: { days: inYear, today },
      unit,
      standardDay,
      averageOn,
      ...(proRateBy && { proRateBy }),
    });
    const used = inYear.reduce((total, { amount }) => total + amount, 0);
    const leftOver = entitlement.days - used;
    // A Worker no longer employed on the anchor day carries nothing.
    const employedOnAnchor =
      employment.startDate <= was.anchor &&
      (employment.leavingDate === null || employment.leavingDate >= was.anchor);
    // Filled again by its stored protecting Types, Working days inside
    // leave in weeks counted again only when Time off changed.
    const storedParts = stored.get(was.id) ?? [];
    const protectors = was.rule.protectedBy;
    const covered = await coveredBy(trx, {
      workerId,
      bounds,
      typeIds: protectors.map(({ typeId }) => typeId),
      days,
    });
    const filled = fillCarryOver({
      left: leftOver,
      // Cut as when it was made: one made before ADR 0088 by its pattern
      // ratio alone.
      rule: proRatedRule(was.rule, entitlement, unit, row.capsProRatedPartYear),
      anchor: was.anchor,
      employed: employedOnAnchor,
      passing: passingOf(entitlement.carryOvers ?? [], entitlement, {
        start: bounds.start,
        end: bounds.end,
      }).filter(({ unused }) => unused > 0),
      protectors: coveringOf(
        protectors,
        (typeId) =>
          storedParts.find(({ protectorTypeId }) => protectorTypeId === typeId)
            ?.protectorName ?? typeId,
        covered,
        unit,
        why === carryOverCauses.timeOffChanged
          ? undefined
          : (typeId) =>
              storedParts.find(
                (part) => !part.passing && part.protectorTypeId === typeId,
              )?.coveredInWeeks ?? 0,
      ),
    });
    const carried = filled.days;
    const { parts: filledParts, second } = tiersApart(filled.parts);
    const storedTier = storedTiers.get(was.id)!;
    const secondWas = storedTier.find(({ tier }) => tier === 2)?.days ?? 0;
    const partsChanged = !sameParts(filledParts, storedParts);
    if (
      leftOver === was.leftOver &&
      carried === was.days &&
      second === secondWas &&
      floatingHolidays === was.floatingHolidays &&
      !partsChanged
    ) {
      continue;
    }
    const after = await trx
      .updateTable("carryOvers")
      .set({
        floatingHolidays: floatingHolidays ?? null,
        ...columnsOf(unit, {
          leftOver,
          days: carried,
          protectedDays: partsTotalOf(filledParts),
        }),
        fixedAt: sql<Date>`now()`,
        version: sql<number>`version + 1`,
      })
      .where("id", "=", was.id)
      .returning([...carryOverColumns, "version"])
      .executeTakeFirstOrThrow();
    const parts = partsChanged
      ? await writeParts(trx, was, unit, filledParts, storedParts)
      : storedParts.map(partOf);
    const tierParts = await writeTierParts(trx, was.id, {
      unit,
      rule: was.rule,
      anchor: was.anchor,
      days: carried,
      second,
    });
    await addChange(trx, {
      record: carryOverRecord,
      kind: "edited",
      by: SYSTEM,
      reason: why,
      before: changeFieldsOf(row, storedParts, storedTier),
      after: changeFieldsOf(after, parts, tierParts),
    });
    carryOvers[index] = carryOverOf(after, parts, tierParts);
    if (
      carried !== was.days ||
      protectedTotalOf(was) !== partsTotalOf(parts) + second
    ) {
      changedIds.add(was.id);
    }
    fixed += 1;
  }
  return fixed;
}
