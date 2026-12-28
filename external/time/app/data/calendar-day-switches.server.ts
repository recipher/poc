import type { Transaction } from "kysely";
import { sql } from "kysely";

import type { DB } from "../../db/types.ts";
import type { Adjustment } from "../lib/balances.ts";
import { type CarryOver, partsTotalOfCarryOver } from "../lib/carry-overs.ts";
import { countsAlike } from "../lib/day-counts.ts";
import {
  countedInBy,
  type LayerAddress,
  resolveType,
  stackOf,
} from "../lib/effective-policy.ts";
import { leaveYearHolding, leaveYearsOf } from "../lib/leave-year.ts";
import { countsEveryDay } from "../lib/policies.ts";
import { backwardPeriodOf } from "../lib/rolling-periods.ts";
import { mostRollingLength } from "../lib/rolling-setting.ts";
import { standingStates } from "../lib/time-off.ts";
import { workersUnder } from "./affected-workers.server.ts";
import { type ClosingWorker, yearsToClose } from "./closed-years.server.ts";
import { readCountingSince } from "./counting-since.server.ts";
import {
  type EffectivePolicies,
  effectivePolicies,
  policyWorkerColumns,
} from "./effective-policies.server.ts";
import { readAdjustments } from "./held-adjustments.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { lockWorker } from "./time-off-core.server.ts";
import type { CountsInOpenYear, Policy } from "./policies-data.ts";

/**
 * Why making the Policies in use `before` into `after`, `policy` alone
 * changed and not yet stored, is refused for the Type with `typeId`, read in
 * `trx` on `today`: it would come into or out of calendar days for Workers
 * under it with Time off, an Adjustment or a Carry-over of it in a Leave
 * year still open, all counted in the unit it has now, which nothing counts
 * again; or in the last 12 months, where it would count per Rolling period,
 * which may reach that far back; or it would count other calendar days for those with Time off
 * of it there, its Adjustments and Carry-overs staying as they are. How
 * many, or nothing where there are none. Without `today`, every year is open.
 */
export async function switchRefusal(
  trx: Transaction<DB>,
  before: readonly Policy[],
  after: readonly Policy[],
  policy: LayerAddress,
  typeId: string,
  today: string | undefined,
): Promise<CountsInOpenYear | undefined> {
  const switched = (await workersUnder(trx, policy)).flatMap((worker) => {
    const [was, is] = [before, after].map((policies) =>
      countedInBy(stackOf(policies, worker), typeId),
    );
    return countsAlike(was!, is!)
      ? []
      : [
          {
            id: worker.id,
            unitSwitched:
              countsEveryDay(was!.unit) !== countsEveryDay(is!.unit),
            rolls:
              resolveType(stackOf(after, worker), typeId)?.settings.counting
                .per === "rolling",
          },
        ];
  });
  if (switched.length === 0) return undefined;
  // Every write of what's looked for takes it, and reads the Policy after.
  for (const id of switched.map(({ id }) => id).sort()) {
    await lockWorker(trx, id);
  }
  const lastUses = await lastUsesOf(
    trx,
    {
      ofTimeOff: switched.map(({ id }) => id),
      ofAmounts: switched
        .filter(({ unitSwitched }) => unitSwitched)
        .map(({ id }) => id),
    },
    typeId,
  );
  if (lastUses.size === 0) return undefined;
  const openFrom =
    today === undefined
      ? () => ""
      : await openYearsFrom(trx, [...lastUses.keys()], typeId, today);
  const rolling = new Set(
    switched.filter(({ rolls }) => rolls).map(({ id }) => id),
  );
  const rollingFrom = today === undefined ? "" : longestPeriodFrom(today);
  const workers = [...lastUses].filter(
    ([workerId, last]) =>
      last >= openFrom(workerId) ||
      (rolling.has(workerId) && last >= rollingFrom),
  ).length;
  return workers === 0
    ? undefined
    : { ok: false, failure: "countsInOpenYear", workers };
}

/** The first day the longest Rolling period may hold that holds `today`. */
const longestPeriodFrom = (today: string) =>
  backwardPeriodOf(today, { count: mostRollingLength.months, unit: "months" })
    .start;

/** Whether `carryOver` carries anything, or a deficit, into its year. */
const carriesSome = (carryOver: CarryOver) =>
  carryOver.days !== 0 || partsTotalOfCarryOver(carryOver) !== 0;

/**
 * The last day that anything counted of the Type with `typeId` reaches, of
 * each Worker with some: for those `ofTimeOff`, their Standing Time off for
 * no Arrival or Occasion, `9999-12-31` for Open Absence, and for those
 * `ofAmounts`, the Leave years of their Adjustments and of the Carry-overs
 * that carry something, by first day.
 */
async function lastUsesOf(
  trx: Transaction<DB>,
  {
    ofTimeOff,
    ofAmounts,
  }: { ofTimeOff: readonly string[]; ofAmounts: readonly string[] },
  typeId: string,
): Promise<Map<string, string>> {
  const timeOff = await trx
    .selectFrom("timeOff")
    .select(["workerId", "lastDay"])
    .where("workerId", "=", sql<string>`any(${[...ofTimeOff]}::text[])`)
    .where("typeId", "=", typeId)
    .where("state", "in", standingStates)
    .where("arrivalId", "is", null)
    .where("occasionId", "is", null)
    .execute();
  const adjustments = await readAdjustments(trx, ofAmounts);
  const carryOvers = await readCarryOvers(trx, ofAmounts);
  const lastUses = new Map<string, string>();
  for (const { workerId, day } of [
    ...timeOff.map(({ workerId, lastDay }) => ({
      workerId,
      day: lastDay ?? "9999-12-31",
    })),
    ...adjustments
      .filter((adjustment) => adjustment.typeId === typeId)
      .map(({ workerId, leaveYearStart }) => ({
        workerId,
        day: leaveYearStart,
      })),
    ...carryOvers
      .filter((carryOver) => carryOver.typeId === typeId)
      .filter(carriesSome)
      .map(({ workerId, anchor }) => ({ workerId, day: anchor })),
  ]) {
    if (day > (lastUses.get(workerId) ?? "")) lastUses.set(workerId, day);
  }
  return lastUses;
}

/**
 * The first day of each of `workerIds`' Leave years still open on `today`,
 * for the Type with `typeId`: the one holding it, or one before it whose
 * Carry-over is still to be made, by their Policies as stored in `trx`.
 */
async function openYearsFrom(
  trx: Transaction<DB>,
  workerIds: readonly string[],
  typeId: string,
  today: string,
): Promise<(workerId: string) => string> {
  const { goLive } = await trx
    .selectFrom("carryOverGoLive")
    .select("goLive")
    .executeTakeFirstOrThrow();
  const countingSinceOf = await readCountingSince(trx);
  const { policyOf } = await effectivePolicies(trx);
  const adjustments = await readAdjustments(trx, workerIds);
  const carryOvers = await readCarryOvers(trx, workerIds);
  const rows = await trx
    .selectFrom("workerCopies")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select((eb) => ["workerCopies.id", ...policyWorkerColumns(eb)])
    .where("workerCopies.id", "=", sql<string>`any(${[...workerIds]}::text[])`)
    .execute();
  const theirs = <Of extends { workerId: string }>(
    of: readonly Of[],
    id: string,
  ) => of.filter(({ workerId }) => workerId === id);
  const from = new Map(
    rows.map((worker) => [
      worker.id,
      openFromOf(worker, policyOf(worker), {
        typeId,
        carryOvers: theirs(carryOvers, worker.id),
        adjustments: theirs(adjustments, worker.id),
        goLive,
        countingSinceOf,
        today,
      }),
    ]),
  );
  return (workerId) => from.get(workerId) ?? "";
}

/** `openYearsFrom` of one Worker, by their Effective Policy. */
function openFromOf(
  worker: ClosingWorker,
  policy: ReturnType<EffectivePolicies["policyOf"]>,
  {
    typeId,
    carryOvers,
    ...closing
  }: {
    typeId: string;
    carryOvers: readonly CarryOver[];
    adjustments: readonly Adjustment[];
    goLive: string;
    countingSinceOf: Awaited<ReturnType<typeof readCountingSince>>;
    today: string;
  },
): string {
  const leaveYears = leaveYearsOf({
    leaveYear: policy.leaveYear,
    startDate: worker.startDate,
    carryOvers,
  });
  // Oldest first.
  const due = yearsToClose({
    worker,
    policy,
    closed: carryOvers,
    ...closing,
  }).find(({ typeIds }) => typeIds.has(typeId));
  const { bounds } =
    due?.leaveYear ?? leaveYearHolding(leaveYears, closing.today);
  return bounds.start;
}
