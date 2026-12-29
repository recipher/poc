// What bringing a Type into or out of calendar days, or having it count
// others of them, would do (ADR 0119), worked out before it's saved: the
// change made as saving makes it, in a transaction always rolled back, and
// the Balances read before it and after.
import { endless } from "../lib/days.ts";
import type { Author } from "@poc/db";
import type { Country } from "@poc/ui/lib/countries";
import { type Kysely, sql, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { amountsAlike } from "../lib/average-working-day.ts";
import { partsTotalOfCarryOver } from "../lib/carry-overs.ts";
import type { SetupEffect, SwitchEffect } from "../lib/counting-change.ts";
import { isAtLayer } from "../lib/effective-policy.ts";
import { leaveYearHolding, leaveYearsBetween } from "../lib/leave-year.ts";
import type { PolicyEntry } from "../lib/policies.ts";
import { countsRolling, rollingTypesOf } from "../lib/rolling-periods.ts";
import { rowsOfEntry } from "../lib/type-settings/index.ts";
import { leaveYearUnitOf } from "../lib/policies.ts";
import { workersUnder } from "./affected-workers.server.ts";
import { readAdjustments } from "./held-adjustments.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import {
  leaveYearFigures,
  type WorkerFacts,
} from "./leave-year-figures.server.ts";
import type { Policy, PolicySetup } from "./policies-data.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";
import { createPolicyEdits } from "./policy-edits.server.ts";
import { unitAbove, withEntry } from "./policy-layers.server.ts";
import {
  holdAboveLayer,
  holdTypes,
  lockedPolicy,
  storeEntry,
} from "./policy-rows.server.ts";
import { readRollingAdjustments } from "./rolling-adjustments.server.ts";
import { readStandingDays } from "./standing-time-off.server.ts";
import {
  countingAgain,
  holdersOf,
  type Switched,
  switchedBy,
} from "./switched-recounts.server.ts";

/** Carries what was worked out from the transaction it rolls back. */
class RolledBack extends Error {
  readonly found: unknown;
  constructor(found: unknown) {
    super("Rolled back: a preview saves nothing");
    this.found = found;
  }
}

/** What `work` finds in a transaction on `db` that's always rolled back. */
async function rolledBack<Found>(
  db: Kysely<DB>,
  work: (trx: Transaction<DB>) => Promise<Found>,
): Promise<Found> {
  try {
    await db.transaction().execute(async (trx) => {
      throw new RolledBack(await work(trx));
    });
  } catch (error) {
    if (error instanceof RolledBack) return error.found as Found;
    throw error;
  }
  throw new Error("A preview always rolls back");
}

/**
 * What it would do on `today` to have the Policy at `layer`, in use or not
 * yet added, say `entry`, or nothing, of the Type with `typeId`: how many
 * Workers in use have Time off of it counted again, or an Adjustment or a
 * Carry-over that converts, and whose Balance would newly fall below nothing,
 * by name, in the Leave year holding `today` or a later one, or in a Rolling
 * period. Nothing where it would count the same days as now. Writes nothing.
 */
export const switchEffect = (
  db: Kysely<DB>,
  author: Author,
  layer: Pick<Policy, "country" | "accountId">,
  change: { typeId: string; entry: PolicyEntry | undefined },
  today: string,
): Promise<SwitchEffect | undefined> =>
  rolledBack(db, async (trx) => {
    const switched = await effectIn(trx, author, layer, change, today);
    return (
      switched && {
        workers: switched.affected.length,
        below: await namesOf(trx, switched.below),
      }
    );
  });

/**
 * `switchEffect` of a whole Policy yet to be added at `layer`: over all the
 * Types it sets by `entries`, each Worker once, with those it switches.
 * `added` puts it there first, in the same transaction, and gives them.
 */
export const setupEffect = (
  db: Kysely<DB>,
  author: Author,
  layer: Pick<Policy, "country" | "accountId">,
  added: (trx: Transaction<DB>) => Promise<PolicySetup["entries"]>,
  today: string,
): Promise<SetupEffect | undefined> =>
  rolledBack(db, async (trx) => {
    const affected = new Set<string>();
    const below = new Set<string>();
    const typeIds: string[] = [];
    // In turn, as they're stored, so that each finds the ones before it.
    for (const [typeId, entry] of Object.entries(await added(trx))) {
      const change = { typeId, entry };
      const switched = await effectIn(trx, author, layer, change, today);
      if (!switched || switched.affected.length === 0) continue;
      typeIds.push(typeId);
      for (const id of switched.affected) affected.add(id);
      for (const id of switched.below) below.add(id);
    }
    if (typeIds.length === 0) return undefined;
    return {
      typeIds,
      workers: affected.size,
      below: await namesOf(trx, [...below]),
    };
  });

/** `switchEffect`, made in `trx`, which the caller rolls back: the Workers' ids. */
async function effectIn(
  trx: Transaction<DB>,
  author: Author,
  layer: Pick<Policy, "country" | "accountId">,
  { typeId, entry }: { typeId: string; entry: PolicyEntry | undefined },
  today: string,
): Promise<{ affected: string[]; below: string[] } | undefined> {
  // Locked as a save locks them, and before the Workers `countingAgain` does,
  // so that neither waits for the other: the layers above, the Policy, the Type.
  const there = (await readPoliciesInUse(trx)).find(isAtLayer(layer));
  await holdAboveLayer(trx, layer);
  if (!there || !(await lockedPolicy(trx, there.id))) {
    await createPolicyEdits(author).policyInUse(
      trx,
      layer.country as Country,
      layer.accountId,
    );
  }
  await holdTypes(trx, [typeId], undefined);
  const before = await readPoliciesInUse(trx);
  const policy = before.find(isAtLayer(layer))!;
  const after = withEntry(before, policy, typeId, entry);
  const edit = { before, after, policy, typeId, today };
  const switched = await switchedBy(trx, edit);
  const inUse = new Set(
    (await workersUnder(trx, policy, { inUse: true })).map(({ id }) => id),
  );
  const workerIds = switched.workerIds.filter((id) => inUse.has(id));
  if (workerIds.length === 0) return undefined;
  const converted = await convertedFor(trx, workerIds, typeId, switched);
  const holding = [
    ...new Set([...(await holdersOf(trx, workerIds, typeId)), ...converted]),
  ];
  const overBefore = await belowNothing(trx, holding, typeId, today);
  const recounted = await countingAgain(trx, edit, async () => {
    if (entry !== undefined) {
      await storeEntry(
        trx,
        { policyId: policy.id, typeId },
        rowsOfEntry(entry, unitAbove(before, policy, typeId)),
      );
      return;
    }
    await trx
      .deleteFrom("policyTypes")
      .where("policyId", "=", policy.id)
      .where("typeId", "=", typeId)
      .execute();
  });
  const affected = holding.filter(
    (id) => recounted.has(id) || converted.has(id),
  );
  const overAfter = await belowNothing(trx, affected, typeId, today);
  const below = affected.filter((id) =>
    [...(overAfter.get(id) ?? [])].some(
      (where) => !overBefore.get(id)?.has(where),
    ),
  );
  return { affected, below };
}

/**
 * Which of `workerIds` have an Adjustment to the Type, or a Carry-over of it
 * that carries something, in a Leave year still open, or an Adjustment to its
 * Rolling periods, that reads as another amount once it's `switched`.
 */
async function convertedFor(
  trx: Transaction<DB>,
  workerIds: readonly string[],
  typeId: string,
  { was, is, closed, until }: Switched,
): Promise<Set<string>> {
  const switchedAmounts = workerIds.filter((workerId) => {
    const [before, after] = [was, is].map((counts) => {
      const { unit, dayCount } = counts({ workerId, typeId }, endless);
      return { unit: leaveYearUnitOf(unit), dayCount };
    });
    return !amountsAlike(before!, after!);
  });
  const isOpen = (workerId: string, day: string) =>
    !closed.some(
      (year) =>
        year.workerId === workerId &&
        year.yearFirstDay <= day &&
        year.yearLastDay >= day,
    ) &&
    !until.some((year) => year.workerId === workerId && year.lastDay >= day);
  const [adjustments, carryOvers, rolling] = await Promise.all([
    readAdjustments(trx, switchedAmounts),
    readCarryOvers(trx, switchedAmounts),
    readRollingAdjustments(trx, switchedAmounts),
  ]);
  return new Set(
    [
      ...adjustments.filter(({ workerId, leaveYearStart }) =>
        isOpen(workerId, leaveYearStart),
      ),
      ...carryOvers.filter(
        (carryOver) =>
          isOpen(carryOver.workerId, carryOver.anchor) &&
          (carryOver.days !== 0 || partsTotalOfCarryOver(carryOver) !== 0),
      ),
      ...rolling,
    ].flatMap((amount) => (amount.typeId === typeId ? [amount.workerId] : [])),
  );
}

/**
 * Where each of `workerIds`' Balance of the Type is below nothing, as `trx`
 * now has it: the first day of each such Leave year from the one holding
 * `today`, or each date over per Rolling period.
 */
async function belowNothing(
  trx: Transaction<DB>,
  workerIds: readonly string[],
  typeId: string,
  today: string,
): Promise<Map<string, Set<string>>> {
  if (workerIds.length === 0) return new Map();
  const [days, adjustments, lastDays] = await Promise.all([
    readStandingDays(
      trx,
      workerIds.map((workerId) => ({
        workerId,
        from: "0001-01-01",
        to: endless,
      })),
      today,
    ),
    readRollingAdjustments(trx, workerIds),
    trx
      .selectFrom("timeOff")
      .select((eb) => ["workerId", eb.fn.max("lastDay").as("lastDay")])
      .where("workerId", "=", sql<string>`any(${[...workerIds]}::text[])`)
      .where("typeId", "=", typeId)
      .groupBy("workerId")
      .execute(),
  ]);
  const lastOf = new Map(
    lastDays.map(({ workerId, lastDay }) => [workerId, lastDay]),
  );
  const yearsOf = ({ worker, leaveYears }: WorkerFacts) => {
    const last = lastOf.get(worker.id);
    return last && last > today
      ? leaveYearsBetween(leaveYears, today, last)
      : [leaveYearHolding(leaveYears, today)];
  };
  const figures = await leaveYearFigures(trx, workerIds, {
    today,
    years: yearsOf,
  });
  return new Map(
    [...figures].map(([workerId, { policy, holidays, years }]) => {
      const rolling = countsRolling(policy)
        ? rollingTypesOf(policy, {
            days: days.get(workerId) ?? [],
            adjustments: adjustments.filter(
              (adjustment) => adjustment.workerId === workerId,
            ),
            calendar: holidays,
            today,
          }).filter(({ type }) => type.id === typeId)
        : [];
      return [
        workerId,
        new Set([
          ...years.flatMap(({ leaveYear, balances }) =>
            balances.some(({ type, left }) => type.id === typeId && left < 0)
              ? [leaveYear.bounds.start]
              : [],
          ),
          ...rolling.flatMap(({ leave }) =>
            leave.days.flatMap(({ date, over }) => (over > 0 ? [date] : [])),
          ),
        ]),
      ];
    }),
  );
}

/** The names of the Workers with `ids`, in order. */
async function namesOf(on: Kysely<DB>, ids: readonly string[]) {
  const rows = await on
    .selectFrom("workerCopies")
    .select("name")
    .where("id", "=", sql<string>`any(${[...ids]}::text[])`)
    .execute();
  return rows.map(({ name }) => name).sort((a, b) => a.localeCompare(b));
}
