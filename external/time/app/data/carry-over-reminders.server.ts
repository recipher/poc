// The reminder (ADR 0074): a Worker is told once, 28 days before carried
// days would lapse, how many and by when, and once before each part of a
// Carry-over's Protected days lapses (ADR 0085), naming the Type that
// protected it. The job's handler sends them from a window by
// `remindCarryOvers`, after making the missing Carry-overs; the Inbox does
// the rest.
import { newId, SYSTEM } from "@poc/db";
import {
  carryOverExpiringDetailType,
  timeSource,
  type CarryOverExpiringEvent,
} from "@poc/events";
import { addToOutbox } from "@poc/events/server";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { entitlementOf } from "../lib/balances.ts";
import {
  type CarryOver,
  nearExpiry,
  reminderLead,
} from "../lib/carry-overs.ts";
import { addDays } from "../lib/days.ts";
import {
  effectivePolicy,
  type EffectivePolicy,
  proRateByOf,
} from "../lib/effective-policy.ts";
import { floatingOf } from "../lib/floating-holidays.ts";
import { leaveYearBounds, leaveYearOn } from "../lib/leave-year.ts";
import { byCounting, type DayUnit } from "../lib/policies.ts";
import { yearUsesOf } from "../lib/protected-days.ts";
import {
  announcesNothing,
  averageDaysOf,
  eachApart,
  readCarryOvers,
} from "./carry-overs.server.ts";
import { readAdjustments } from "./entitlements.server.ts";
import { readHeldHolidays } from "./held-holidays.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { passingOf } from "./protected-days.server.ts";
import { lockWorker } from "./time-off-core.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";
import { dayInUnit } from "../lib/units.ts";

/** A Worker as a reminder reads them, with their Effective Policy today. */
interface RemindedWorker {
  workerId: string;
  startDate: string;
  leavingDate: string | null;
  policy: EffectivePolicy;
}

/**
 * What may be due a reminder, with its Type's name: a Carry-over's days
 * carried by the ordinary rule, or a part of its Protected days, the one
 * in the latest Carry-over its days have passed into.
 */
type Candidate = RemindedWorker & {
  carryOverId: string;
  typeId: string;
  typeName: string;
  /** The last day the days may be used. */
  lastDay: string;
  part?: { protectorTypeId: string; protectorName: string };
};

/**
 * Sends the reminders due on `today`: for every Carry-over within
 * `reminderLead` days of its expiry date, and every part of a
 * Carry-over's Protected days within as many of its use-by date, not yet
 * expired and not yet reminded, of a Worker in use who hasn't left, of a
 * Type that counts against an Entitlement in their Effective Policy
 * today, whose days some would lapse, puts a `Carry-over expiring` Event
 * by System in the outbox and marks what it reminded, in one transaction
 * under the Worker's lock (ADR 0067). Use goes soonest to lapse first, as
 * the Entitlement has it (ADR 0085), counting all Standing Time off of the
 * Type up to and including the last day (Requested included). A part's
 * Event names its protecting Type (`protectedBy`), and the mark goes on
 * the part in every Carry-over it has passed into, so it's reminded once
 * however many year ends it passes. Marking is no Change. A deficit,
 * nothing carried and days that never expire are never reminded; one
 * reminded is never reminded again, even fixed again. Resolves to how
 * many it reminded. A failure is logged and the rest carry on; then it
 * rejects, so that the run shows, and the next run reminds it.
 */
export async function remindCarryOvers(
  db: Kysely<DB>,
  today: string,
): Promise<number> {
  const workerColumns = [
    "workerCopies.country",
    "workerCopies.accountId",
    "workerCopies.startDate",
    "workerCopies.leavingDate",
  ] as const;
  // The days carried by the ordinary rule, as its one Tier part holds them
  // (ADR 0088).
  const ordinary = await db
    .selectFrom("carryOvers")
    .innerJoin("carryOverTierParts as tierPart", (join) =>
      join
        .onRef("tierPart.carryOverId", "=", "carryOvers.id")
        .on("tierPart.tier", "=", 1),
    )
    .innerJoin("workerCopies", "workerCopies.id", "carryOvers.workerId")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .innerJoin("types", "types.id", "carryOvers.typeId")
    .select((eb) => [
      "carryOvers.id",
      "carryOvers.workerId",
      "carryOvers.typeId",
      "types.name as typeName",
      "carryOvers.anchor",
      "tierPart.useBy",
      ...workerColumns,
      eb.fn
        .coalesce("accountCopies.archived", eb.val(false))
        .as("accountArchived"),
    ])
    .where("tierPart.remindedAt", "is", null)
    .where((eb) =>
      eb.or([
        eb("tierPart.days", ">", sql<string>`0`),
        eb("tierPart.minutes", ">", 0),
      ]),
    )
    .where("tierPart.useBy", "is not", null)
    // Days carried last at most 11 months into the year they count in.
    .where("carryOvers.anchor", "<=", today)
    .where("carryOvers.anchor", ">", addDays(today, -366))
    .where("workerCopies.archived", "=", false)
    .where((eb) =>
      eb.or([
        eb("workerCopies.leavingDate", "is", null),
        eb("workerCopies.leavingDate", ">=", today),
      ]),
    )
    .orderBy("carryOvers.anchor")
    .orderBy("carryOvers.id")
    .execute();
  // Every part near its use-by date in a Carry-over into a year begun,
  // reminded or not: a part passes from one Carry-over into the next, and
  // is reminded once, as the latest.
  const parts = await db
    .selectFrom("carryOverProtectedDays as part")
    .innerJoin("carryOvers", "carryOvers.id", "part.carryOverId")
    .innerJoin("workerCopies", "workerCopies.id", "carryOvers.workerId")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .innerJoin("types", "types.id", "carryOvers.typeId")
    .innerJoin("types as protector", "protector.id", "part.protectorTypeId")
    .select((eb) => [
      "carryOvers.id as carryOverId",
      "carryOvers.workerId",
      "carryOvers.typeId",
      "types.name as typeName",
      "carryOvers.anchor",
      "part.protectorTypeId",
      "protector.name as protectorName",
      "part.useBy",
      "part.days",
      "part.minutes",
      "part.remindedAt",
      ...workerColumns,
      eb.fn
        .coalesce("accountCopies.archived", eb.val(false))
        .as("accountArchived"),
    ])
    .where("part.useBy", ">=", today)
    .where("part.useBy", "<=", addDays(today, reminderLead))
    .where("carryOvers.anchor", "<=", today)
    .where("workerCopies.archived", "=", false)
    .where((eb) =>
      eb.or([
        eb("workerCopies.leavingDate", "is", null),
        eb("workerCopies.leavingDate", ">=", today),
      ]),
    )
    .orderBy("carryOvers.anchor")
    .orderBy("carryOvers.id")
    .orderBy("part.id")
    .execute();
  const policies = createPoliciesData(db, SYSTEM, announcesNothing);
  const [policiesInUse, types] = await Promise.all([
    policies.policiesInUse(),
    policies.listTypes(),
  ]);
  /**
   * The Worker of `row` with their Effective Policy today, where the
   * Type counts against an Entitlement in it: days carried of a Type
   * that no longer counts add to nothing.
   */
  const counting = (
    row: (typeof ordinary)[number] | (typeof parts)[number],
  ) => {
    const policy = effectivePolicy({
      policies: policiesInUse,
      types,
      worker: row,
      accountArchived: row.accountArchived,
    });
    const counts = policy.types.some(
      ({ type, settings }) =>
        type.id === row.typeId &&
        byCounting(settings.counting, {
          none: () => false,
          leaveYear: () => true,
          arrival: () => false,
        }),
    );
    return counts
      ? {
          workerId: row.workerId,
          startDate: row.startDate,
          leavingDate: row.leavingDate,
          policy,
        }
      : undefined;
  };
  const due: Candidate[] = ordinary.flatMap((row): Candidate[] => {
    const lastDay = row.useBy!;
    if (!nearExpiry(lastDay, today)) return [];
    const worker = counting(row);
    if (!worker) return [];
    const { id: carryOverId, typeId, typeName } = row;
    return [{ ...worker, carryOverId, typeId, typeName, lastDay }];
  });
  // Each part by what it is however many Carry-overs it has passed into:
  // its Worker, Type, protecting Type and use-by date. The latest is
  // reminded, unless one is already.
  const chains = new Map<string, typeof parts>();
  for (const row of parts) {
    const key = [row.workerId, row.typeId, row.protectorTypeId, row.useBy];
    chains.set(key.join(" "), [...(chains.get(key.join(" ")) ?? []), row]);
  }
  for (const chain of chains.values()) {
    if (chain.some(({ remindedAt }) => remindedAt !== null)) continue;
    const latest = chain.at(-1)!;
    if (Number(latest.days ?? latest.minutes ?? 0) <= 0) continue;
    const worker = counting(latest);
    if (!worker) continue;
    due.push({
      ...worker,
      carryOverId: latest.carryOverId,
      typeId: latest.typeId,
      typeName: latest.typeName,
      lastDay: latest.useBy!,
      part: {
        // Joined to its protecting Type: never days carried by the
        // ordinary rule passing through, not yet reminded on their own.
        protectorTypeId: latest.protectorTypeId!,
        protectorName: latest.protectorName,
      },
    });
  }
  return eachApart(
    db,
    due,
    async (trx, candidate) =>
      (await remindCarryOver(trx, candidate, today)) ? 1 : 0,
    {
      failure: (candidate) =>
        candidate.part
          ? `Couldn't remind Carry-over ${candidate.carryOverId}'s days protected by ${candidate.part.protectorName}`
          : `Couldn't remind Carry-over ${candidate.carryOverId}`,
      summary: (failed, reminded) =>
        `Couldn't remind ${failed} Carry-over${failed === 1 ? "" : "s"}, after reminding ${reminded}: the next run reminds them.`,
    },
  );
}

/**
 * Reminds `candidate` in `trx` under its Worker's lock, if it's still not
 * reminded and some of its days would lapse: resolves to whether it did.
 */
async function remindCarryOver(
  trx: Transaction<DB>,
  candidate: Candidate,
  today: string,
): Promise<boolean> {
  await lockWorker(trx, candidate.workerId);
  // As it is now, under the lock: another run may have reminded it, or a
  // write fixed it again.
  const { part } = candidate;
  const chain = part
    ? await trx
        .selectFrom("carryOverProtectedDays as part")
        .innerJoin("carryOvers", "carryOvers.id", "part.carryOverId")
        .select(["part.id", "part.remindedAt"])
        .where("carryOvers.workerId", "=", candidate.workerId)
        .where("carryOvers.typeId", "=", candidate.typeId)
        .where("part.protectorTypeId", "=", part.protectorTypeId)
        .where("part.useBy", "=", candidate.lastDay)
        .execute()
    : await trx
        .selectFrom("carryOverTierParts")
        .select(["carryOverId as id", "remindedAt"])
        .where("carryOverId", "=", candidate.carryOverId)
        .where("tier", "=", 1)
        .execute();
  if (chain.some(({ remindedAt }) => remindedAt !== null)) return false;
  const { unit, unused } = await unusedOf(trx, candidate, today);
  if (unused <= 0) return false;
  await addToOutbox(trx, {
    source: timeSource,
    detailType: carryOverExpiringDetailType,
    detail: {
      id: newId(),
      by: SYSTEM,
      carryOverId: candidate.carryOverId,
      workerId: candidate.workerId,
      typeId: candidate.typeId,
      typeName: candidate.typeName,
      ...(unit === "hours"
        ? { unit, unusedMinutes: unused }
        : { unusedDays: unused }),
      lastDay: candidate.lastDay,
      ...(part ? { protectedBy: part.protectorName } : {}),
    },
  } satisfies CarryOverExpiringEvent);
  const ids = chain.map(({ id }) => id);
  if (part) {
    await trx
      .updateTable("carryOverProtectedDays")
      .set({ remindedAt: sql`now()` })
      .where("id", "=", sql<string>`any(${ids}::text[])`)
      .execute();
  } else {
    // Its Tier part and, for the server a deploy behind, the Carry-over.
    await trx
      .updateTable("carryOverTierParts")
      .set({ remindedAt: sql`now()` })
      .where("carryOverId", "=", candidate.carryOverId)
      .where("tier", "=", 1)
      .execute();
    await trx
      .updateTable("carryOvers")
      .set({ remindedAt: sql`now()` })
      .where("id", "=", candidate.carryOverId)
      .execute();
  }
  return true;
}

/**
 * How many of `candidate`'s days are unused on its last day, as the
 * Entitlement of the Leave year its Carry-over counts in uses them on
 * `today`: soonest to lapse first (ADR 0085). A part that outlasts that
 * year passes into the next unused, and is used there before its date by
 * the next year's Standing Time off, soonest to lapse first, as a part
 * passing through. None where it can't be found, or has passed already.
 * In the unit the Type counts in today, minutes in hours, a Carry-over
 * fixed in the other converted at the average working day.
 */
async function unusedOf(
  trx: Transaction<DB>,
  candidate: Candidate,
  today: string,
): Promise<{ unit: DayUnit; unused: number }> {
  const { workerId, typeId, policy, part, lastDay } = candidate;
  const counting = policy.types.flatMap(({ type, settings }) =>
    type.id === typeId
      ? byCounting(settings.counting, {
          none: () => [],
          leaveYear: (perYear) => [perYear],
          arrival: () => [],
        })
      : [],
  )[0];
  const unit = counting?.unit ?? "days";
  const none = { unit, unused: 0 };
  const allowance = counting?.allowance;
  const carryOvers = (await readCarryOvers(trx, [workerId])).filter(
    (carryOver) => carryOver.typeId === typeId,
  );
  const carryOver = carryOvers.find(({ id }) => id === candidate.carryOverId);
  if (allowance === undefined || !carryOver) return none;
  const year = leaveYearOn(policy.leaveYear, carryOver.anchor);
  const bounds = leaveYearBounds(policy.leaveYear, year);
  const next = leaveYearBounds(policy.leaveYear, year + 1);
  const reads = createTimeOffReads(trx, SYSTEM, announcesNothing);
  const [days, adjustments, held, { standardDay, averageOn }] =
    await Promise.all([
      reads.standingDays(
        workerId,
        bounds.start,
        lastDay > bounds.end ? lastDay : bounds.end,
        today,
      ),
      readAdjustments(trx, [workerId]),
      readHeldHolidays(trx, [workerId]),
      averageDaysOf(trx, workerId, today),
    ]);
  const ofType = days
    .filter((day) => day.typeId === typeId)
    .map(dayInUnit(unit));
  const holidays = held.get(workerId);
  const floatingInto = holidays && floatingOf(policy, holidays);
  const entitlement = entitlementOf({
    allowance,
    bounds,
    employment: {
      startDate: candidate.startDate,
      leavingDate: candidate.leavingDate,
    },
    adjustments: adjustments.filter((made) => made.typeId === typeId),
    carryOvers,
    use: { days: ofType, today },
    held: floatingInto?.typeId === typeId ? floatingInto.held : undefined,
    unit,
    standardDay,
    averageOn,
    ...(holidays &&
      counting?.proRate !== false && {
        proRateBy: proRateByOf(policy, holidays),
      }),
  });
  const index = (entitlement.carryOvers ?? []).findIndex(
    ({ id }) => id === carryOver.id,
  );
  const inUnit = entitlement.carryOvers?.[index];
  if (!inUnit) return none;
  if (!part) return { unit, unused: entitlement.uses?.[index]?.unused ?? 0 };
  const isPart = ({
    protectorTypeId,
    useBy,
  }: {
    protectorTypeId: string | null;
    useBy: string | null;
  }) => protectorTypeId === part.protectorTypeId && useBy === lastDay;
  const partIndex = (inUnit.protectedDays ?? []).findIndex(isPart);
  if (partIndex < 0) return none;
  if (lastDay <= bounds.end) {
    return {
      unit,
      unused: entitlement.partUses?.[index]?.[partIndex]?.unused ?? 0,
    };
  }
  // It outlasts the year: what passes into the next, used there first.
  const passing = passingOf(entitlement.carryOvers ?? [], entitlement, bounds);
  const into: CarryOver = {
    ...inUnit,
    id: "next",
    yearFirstDay: bounds.start,
    yearLastDay: bounds.end,
    anchor: next.start,
    days: 0,
    protectedDays: passing.map(({ unused, ...passed }) => ({
      ...passed,
      passing: true,
      days: unused,
    })),
  };
  const { partUses } = yearUsesOf({
    carryOvers: [into],
    own: 0,
    days: ofType.filter(({ date }) => date >= next.start && date <= next.end),
    bounds: next,
    today,
  });
  const passedIndex = into.protectedDays!.findIndex(isPart);
  return {
    unit,
    unused: passedIndex < 0 ? 0 : (partUses[0]?.[passedIndex]?.unused ?? 0),
  };
}
