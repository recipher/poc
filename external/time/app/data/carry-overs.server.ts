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
import { type Adjustment, balancesOf, proRatedRule } from "../lib/balances.ts";
import {
  type CarryOver,
  carryOverRecord,
  isTierPart,
  ruleEnding,
  type CarryOverPart,
  partsTotalOf,
} from "../lib/carry-overs.ts";
import { pausingTimeOff } from "../lib/accrual.ts";
import { addDays } from "../lib/days.ts";
import { type EffectivePolicy, proRateByOf } from "../lib/effective-policy.ts";
import { groupedBy } from "../lib/grouped.ts";
import { floatingHolidaysCount, floatingOf } from "../lib/floating-holidays.ts";
import {
  type AverageDayOn,
  averageWorkingDays,
} from "../lib/average-working-day.ts";
import { byCounting, type Type, waitingPeriodIn } from "../lib/policies.ts";
import { fillCarryOver } from "../lib/protected-days.ts";
import { standardDayMinutes } from "../lib/working-days.ts";
import { readAdjustments } from "./entitlements.server.ts";
import { readCountingSince } from "./counting-since.server.ts";
import { readHeldHolidays } from "./held-holidays.server.ts";
import { readPatterns } from "./held-patterns.server.ts";
import {
  coveredBy,
  coveringOf,
  passingOf,
  writeParts,
} from "./protected-days.server.ts";
import { stepColumns, writeCarryOverSteps } from "./step-columns.server.ts";
import { writeTierParts } from "./tier-parts.server.ts";
import {
  carryOverColumns,
  changeFieldsOf,
  closedStepsColumns,
  columnsOf,
} from "./carry-over-rows.server.ts";
import { calendarFor, lockWorker } from "./time-off-core.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";
import { workersWithPolicies } from "./workers-in-use.server.ts";
import { waitingPeriodColumns } from "./waiting-period-columns.server.ts";
import {
  readClosedYears,
  yearsToClose,
  type ClosedByType,
  type ClosingWorker,
  type YearToClose,
} from "./closed-years.server.ts";
import { readHeldRows } from "./held-carry-overs.server.ts";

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
  return (await readHeldRows(db, rows)).map(({ carryOver }) => carryOver);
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

/**
 * Makes the missing Carry-overs on `today`: for each Worker in use, of
 * every Leave year that has ended since their last Carry-over, oldest
 * first, so that each brings forward what the one before carried
 * (ADR 0106), by their Effective Policy today. Each Type goes by its own
 * last Carry-over, or the Worker's last of any Type where it has none; a
 * Worker with none at all has only their last ended Leave year closed.
 * One cut down to start the day after the last closed one also holds the
 * twelve months it was cut from, and carries all that's left, or any
 * deficit, whatever the Policy's Tiers say (`ruleEnding`).
 * A year is closed only where it ended on or after go-live and on or after
 * the day the Type began counting per Leave year for that Worker
 * (ADR 0073, amended), and they're employed on its anchor, the first day
 * of the next, and on a day in it, or have an Adjustment of the Type made for
 * it, as one made before they started may be. There's one for every Type that counts in that Policy, even
 * when nothing carries. Each holds the year's bounds, its anchor, the rule and Waiting period of the Policy, the Allowance it
 * gives the year, with the Type's own and its Steps where it has any, the
 * Types pausing its Accrual where it's on monthly Accrual, the year's Floating
 * Holidays where the Policy floats them into its Type, what was left (the
 * year's Balance, Requested Leave counted as used, the days they paused
 * taken off and rounded up, as a closed year's are) and the days carried
 * (`carriedOf`). It only ever adds one that's missing, never changing
 * one there is, so running it again changes nothing. Each Worker's are
 * made in one transaction of their own under their lock (ADR 0067), all
 * their years or none, each with its "added" Change by System; none is announced. Resolves to how many
 * it made. A Worker's failure is logged and the rest carry on; then it
 * rejects, saying how many Workers' failed, so that the run shows.
 */
export async function makeCarryOvers(
  db: Kysely<DB>,
  today: string,
): Promise<number> {
  const [{ goLive }, { workers, types }, countingSinceOf] = await Promise.all([
    db.selectFrom("carryOverGoLive").select("goLive").executeTakeFirstOrThrow(),
    workersWithPolicies(db, today, { includingLeft: true }),
    readCountingSince(db),
  ]);
  const workerIds = workers.map(({ id }) => id);
  const [closedYears, everyAdjustment] = await Promise.all([
    readClosedYears(db, workerIds),
    readAdjustments(db, workerIds),
  ]);
  const adjustedBy = groupedBy(
    everyAdjustment,
    ({ workerId }) => workerId,
    (adjustment) => adjustment,
  );
  const yearsOf = (
    worker: ClosingWorker,
    policy: EffectivePolicy,
    closed: readonly ClosedByType[] = [],
    adjustments: readonly Adjustment[] = [],
  ) =>
    yearsToClose({
      worker,
      policy,
      closed,
      adjustments,
      goLive,
      countingSinceOf,
      today,
    });
  const due = workers.flatMap(({ policy, ...worker }) =>
    yearsOf(
      worker,
      policy,
      closedYears.get(worker.id),
      adjustedBy.get(worker.id),
    ).length > 0
      ? [{ worker, policy }]
      : [],
  );
  return eachApart(
    db,
    due,
    async (trx, { worker: found, policy }) => {
      await lockWorker(trx, found.id);
      // Again, now it's locked: a corrected Start date may have redrawn
      // their Leave years since, and one closed by the old would overlap.
      const worker = {
        ...found,
        ...(await trx
          .selectFrom("workerCopies")
          .select(["startDate", "serviceDate", "leavingDate"])
          .where("id", "=", found.id)
          .executeTakeFirstOrThrow()),
      };
      const closed = await readClosedYears(trx, [worker.id]);
      const years = yearsOf(
        worker,
        policy,
        closed.get(worker.id),
        await readAdjustments(trx, [worker.id]),
      );
      let made = 0;
      // In turn: each reads the Carry-over the one before it made.
      for (const year of years) {
        made += await makeWorkerCarryOvers(
          trx,
          worker,
          policy,
          year,
          today,
          types,
        );
      }
      return made;
    },
    {
      failure: ({ worker }) =>
        `Couldn't make the Carry-overs of Worker ${worker.id}`,
      summary: (failed, made) =>
        `Couldn't make the Carry-overs of ${failed} Worker${failed === 1 ? "" : "s"}, after making ${made} for the rest: the next run makes them.`,
    },
  );
}

/**
 * Makes the Worker's missing Carry-overs out of `leaveYear`, one of their
 * Leave years, of the Types with `typeIds`, by `policy`, in `trx`, already
 * under their lock: resolves to how many.
 */
async function makeWorkerCarryOvers(
  trx: Transaction<DB>,
  worker: ClosingWorker,
  policy: EffectivePolicy,
  { leaveYear, typeIds }: YearToClose,
  today: string,
  types: readonly Pick<Type, "id" | "name">[],
): Promise<number> {
  const { bounds, cutFrom } = leaveYear;
  const reads = createTimeOffReads(trx, SYSTEM, announcesNothing);
  const [days, occasionDays, adjustments, carryOvers, held, patterns] =
    await Promise.all([
      reads.standingDays(worker.id, bounds.start, bounds.end, today),
      reads.occasionDays(worker.id, bounds.start, bounds.end, today),
      readAdjustments(trx, [worker.id]),
      readCarryOvers(trx, [worker.id]),
      readHeldHolidays(trx, [worker.id]),
      readPatterns(trx, [worker.id]),
    ]);
  // What pauses a Type's Accrual in the year (ADR 0097).
  const pausing = await pausingTimeOff(policy, bounds, (from, to) =>
    reads.standingTimeOff(worker.id, from, to),
  );
  const holidays = held.get(worker.id);
  const floatingInto = holidays && floatingOf(policy, holidays);
  const balances = balancesOf({
    leaveYear,
    types: policy.types,
    startDate: worker.startDate,
    serviceDate: worker.serviceDate,
    leavingDate: worker.leavingDate,
    days,
    pausing,
    closes: true,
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
          rolling: () => [],
          occasion: () => [],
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
    occasionDays,
  });
  const nameOf = (typeId: string) =>
    types.find(({ id }) => id === typeId)?.name ?? typeId;
  let made = 0;
  for (const { type, settings } of policy.types) {
    if (!typeIds.has(type.id)) continue;
    const balance = balances.find((balance) => balance.type.id === type.id);
    const counting = byCounting(settings.counting, {
      none: () => undefined,
      leaveYear: (perYear) => perYear,
      rolling: () => undefined,
      occasion: () => undefined,
      arrival: () => undefined,
    });
    if (!balance || !counting) continue;
    const rule = ruleEnding(counting.carryOver, cutFrom);
    const anchor = addDays(bounds.end, 1);
    // Its caps pro-rated by the year's whole pro-rating figure, as its
    // Allowance was (ADR 0088); the rule stored whole beside them.
    const proRated = proRatedRule(rule, balance.entitlement, balance.unit);
    const filled = fillCarryOver({
      left: balance.left,
      rule: proRated,
      anchor,
      employed: true,
      passing: passingOf(
        balance.entitlement.carryOvers ?? [],
        balance.entitlement,
        leaveYear,
      ),
      protectors: coveringOf(rule.protectedBy, nameOf, covered, balance.unit),
    });
    const { parts: filledParts, second } = tiersApart(filled.parts);
    const closedSteps = counting.steps && {
      ownAllowance: counting.allowance,
      ...counting.steps,
    };
    const row = await trx
      .insertInto("carryOvers")
      .values({
        id: newId(),
        workerId: worker.id,
        typeId: type.id,
        yearFirstDay: bounds.start,
        yearLastDay: bounds.end,
        anchor,
        cutFromFirstDay: cutFrom?.start ?? null,
        cutFromLastDay: cutFrom?.end ?? null,
        monthsAfterStart: leaveYear.monthsAfterStart ?? null,
        // What it goes back to, if it's ever redrawn whole (ADR 0104).
        wholeRule: cutFrom ? JSON.stringify(counting.carryOver) : null,
        deficitCarries: rule.deficitCarries,
        capsProRatedPartYear: true,
        // Its Policy's, whether or not it reached into the year (ADR 0098).
        ...waitingPeriodColumns(waitingPeriodIn(counting.waitingPeriod)),
        // Only on monthly Accrual, the one way a Type is paused (ADR 0097).
        pausedBy:
          counting.accrual === "monthly" ? [...(counting.pausedBy ?? [])] : [],
        // A count of Holidays, in either unit.
        floatingHolidays:
          balance.unit === "hours" && floatingInto?.typeId === type.id
            ? floatingHolidaysCount(floatingInto.held, bounds, worker)
            : (balance.entitlement.floatingHolidays ?? null),
        unit: balance.unit,
        ...closedStepsColumns(balance.unit, closedSteps),
        ...columnsOf(balance.unit, {
          // The one its Steps gave the year, where it has any (ADR 0105).
          allowance: balance.entitlement.allowance,
          leftOver: balance.left,
          deficit: Math.min(filled.days, 0),
          protectedDays: partsTotalOf(filledParts),
        }),
      })
      .onConflict((oc) =>
        oc.columns(["workerId", "typeId", "anchor"]).doNothing(),
      )
      .returning([...carryOverColumns, "version"])
      .executeTakeFirst();
    if (!row) continue;
    const stepRows = stepColumns(closedSteps?.list ?? [], balance.unit);
    await writeCarryOverSteps(trx, row.id, stepRows);
    const parts = await writeParts(trx, row, balance.unit, filledParts);
    const tierParts = await writeTierParts(trx, row.id, {
      unit: balance.unit,
      rule,
      proRated,
      anchor,
      cutFrom,
      days: filled.days,
      second,
    });
    await addChange(trx, {
      record: carryOverRecord,
      kind: "added",
      by: SYSTEM,
      before: null,
      after: changeFieldsOf(row, { parts, tierParts, steps: stepRows }),
    });
    made += 1;
  }
  return made;
}

/**
 * `parts` as filled, apart from a second Tier's, and the days that kept:
 * stored in its own Tier part, not with the Protected days.
 */
export const tiersApart = (parts: readonly CarryOverPart[]) => ({
  parts: parts.filter((part) => !isTierPart(part)),
  second: partsTotalOf(parts.filter(isTierPart)),
});
