// The reminder (ADR 0074): a Worker is told once, 28 days before carried
// days would lapse, how many and by when: once for each Tier part (ADR
// 0088), and once before each part of a Carry-over's Protected days lapses
// (ADR 0085), naming the Type that protected it, each naming the year its
// days came from. The job's handler sends them from a window by
// `remindCarryOvers`, after making the missing Carry-overs; the Inbox does
// the rest.
import { newId, SYSTEM } from "@poc/db";
import {
  carryOverExpiringDetailType,
  timeSource,
  type CarryOverExpiringEvent,
} from "@poc/events";
import { addToOutbox } from "@poc/events/server";
import {
  type QueryCreator,
  type RawBuilder,
  sql,
  type Kysely,
  type Transaction,
} from "kysely";

import type { DB } from "../../db/types.ts";
import { entitlementOf } from "../lib/balances.ts";
import { type CarryOver, reminderLead } from "../lib/carry-overs.ts";
import { addDays, partsOf } from "../lib/days.ts";
import { type EffectivePolicy, proRateByOf } from "../lib/effective-policy.ts";
import { floatingOf } from "../lib/floating-holidays.ts";
import {
  leaveYearAfter,
  type LeaveYearBounds,
  leaveYearHolding,
  leaveYearsOf,
} from "../lib/leave-year.ts";
import { carriedYearOf } from "../lib/leave-year-names.ts";
import {
  byCounting,
  type DayUnit,
  type TierNumber,
  waitingPeriodIn,
} from "../lib/policies.ts";
import { yearUsesOf } from "../lib/protected-days.ts";
import {
  announcesNothing,
  averageDaysOf,
  eachApart,
} from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { readAdjustments } from "./held-adjustments.server.ts";
import { readHeldHolidays } from "./held-holidays.server.ts";
import { carriedToOf, passingOf } from "./protected-days.server.ts";
import { lockWorker } from "./time-off-core.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";
import {
  effectivePolicies,
  policyWorkerColumns,
} from "./effective-policies.server.ts";
import { dayInUnit } from "../lib/units.ts";

/** A Worker as a reminder reads them, with their Effective Policy today. */
interface RemindedWorker {
  workerId: string;
  startDate: string;
  serviceDate: string | null;
  leavingDate: string | null;
  policy: EffectivePolicy;
}

/**
 * What may be due a reminder, with its Type's name: a Tier part of a
 * Carry-over's days carried by the ordinary rule (ADR 0088), or a part of
 * its Protected days, or days carried by the ordinary rule passing through
 * it, the one in the latest Carry-over its days have passed into.
 */
type Candidate = RemindedWorker & {
  carryOverId: string;
  typeId: string;
  typeName: string;
  /** The last day the days may be used. */
  lastDay: string;
  /** The first day of the Leave year the days were left in. */
  carriedFrom: string;
  /** That Leave year, both its days. */
  leftIn: LeaveYearBounds;
  /** The Tier, where it's the Carry-over's own Tier part. */
  tier?: TierNumber;
  /** The Type whose Time off protects the days, `null` for ordinary days. */
  protector: { id: string; name: string } | null;
  /** Whether it has been reminded of. */
  reminded: boolean;
};

/** A Tier part or a part beyond it, as the candidates' queries read it. */
interface PartRow {
  carryOverId: string;
  workerId: string;
  typeId: string;
  typeName: string;
  anchor: string;
  tier: TierNumber | null;
  partId: string | null;
  protectorTypeId: string | null;
  protectorName: string | null;
  useBy: string | null;
  carriedFrom: string;
  carriedTo: string | null;
  yearFirstDay: string;
  yearLastDay: string;
  days: string | null;
  minutes: number | null;
  remindedAt: Date | null;
  country: string;
  accountId: string | null;
  startDate: string;
  serviceDate: string | null;
  leavingDate: string | null;
  accountArchived: boolean;
}

/**
 * Sends the reminders due on `today`: for every Tier part of a Carry-over
 * (ADR 0088) and every part of its Protected days, each within
 * `reminderLead` days of its use-by date, not yet expired and not yet
 * reminded, of a Worker in use who hasn't left, of a Type that counts
 * against an Entitlement in their Effective Policy today, whose days some
 * would lapse, puts a `Carry-over expiring` Event by System in the outbox
 * and marks what it reminded, in one transaction under the Worker's lock
 * (ADR 0067). Use goes soonest to lapse first, as the Entitlement has it
 * (ADR 0085), counting all Standing Time off of the Type up to and
 * including the last day (Requested included). Every Event names the
 * Leave year its days were left in, by its first and last days
 * (`carriedFrom`) and the year it starts in (`carriedFromYear`), and a Protected
 * part's its protecting Type (`protectedBy`) too. Days that outlast the next
 * Leave year pass into its Carry-over as a part, and are reminded once
 * whichever Carry-over holds them, as the latest: the mark goes on them in
 * every Carry-over they have passed into, the Tier part they began in
 * among them. Marking is no Change. A deficit, nothing carried and days
 * that never expire are never reminded; one reminded is never reminded
 * again, even fixed again. Resolves to how many it reminded. A failure is
 * logged and the rest carry on; then it rejects, so that the run shows,
 * and the next run reminds it.
 */
export async function remindCarryOvers(
  db: Kysely<DB>,
  today: string,
): Promise<number> {
  const due = (await nearingUseBy(db, today)).filter(
    ({ reminded }) => !reminded,
  );
  return eachApart(
    db,
    due,
    async (trx, candidate) =>
      (await remindCarryOver(trx, candidate, today)) ? 1 : 0,
    {
      failure: (candidate) =>
        candidate.protector
          ? `Couldn't remind Carry-over ${candidate.carryOverId}'s days protected by ${candidate.protector.name}`
          : `Couldn't remind Carry-over ${candidate.carryOverId}`,
      summary: (failed, reminded) =>
        `Couldn't remind ${failed} Carry-over${failed === 1 ? "" : "s"}, after reminding ${reminded}: the next run reminds them.`,
    },
  );
}

/**
 * How many of the Worker with `workerId`'s Carry-overs are within the
 * reminder's window on `today` with days that would lapse, reminded of
 * already or not: what Home counts (ADR 0107), by the reminder's own rule,
 * each Tier part and each part of the Protected days one of its own.
 */
export async function countExpiringCarryOvers(
  db: Kysely<DB>,
  workerId: string,
  today: string,
): Promise<number> {
  let expiring = 0;
  for (const candidate of await nearingUseBy(db, today, workerId)) {
    const { unused } = await unusedOf(db, candidate, today);
    if (unused > 0) expiring += 1;
  }
  return expiring;
}

/**
 * Every part of a Carry-over within `reminderLead` days of its use-by date
 * on `today`, not yet expired, as `remindCarryOvers` says of its Worker and
 * its Type, reminded of or not: of the Worker with `workerId` alone, if
 * given. Whether any of its days are unused is `unusedOf`'s to say.
 */
async function nearingUseBy(
  db: Kysely<DB>,
  today: string,
  workerId?: string,
): Promise<Candidate[]> {
  // Every Tier part and every part beyond them near its use-by date in a
  // Carry-over into a year begun, reminded or not: days pass from one
  // Carry-over into the next, and are reminded once, as the latest.
  const rows: PartRow[] = await db
    .with("part", everyPart)
    .selectFrom("part")
    .innerJoin("carryOvers", "carryOvers.id", "part.carryOverId")
    .innerJoin("workerCopies", "workerCopies.id", "carryOvers.workerId")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .innerJoin("types", "types.id", "carryOvers.typeId")
    .leftJoin("types as protector", "protector.id", "part.protectorTypeId")
    .select((eb) => [
      "carryOvers.id as carryOverId",
      "carryOvers.workerId",
      "carryOvers.typeId",
      "types.name as typeName",
      "carryOvers.anchor",
      "part.tier",
      "part.partId",
      "part.protectorTypeId",
      "protector.name as protectorName",
      "part.useBy",
      eb.fn
        .coalesce("part.carriedFrom", "carryOvers.yearFirstDay")
        .as("carriedFrom"),
      carriedToOf(sql.ref("carryOvers.id"), sql.ref("part.carriedFrom")).as(
        "carriedTo",
      ),
      "carryOvers.yearFirstDay",
      "carryOvers.yearLastDay",
      "part.days",
      "part.minutes",
      "part.remindedAt",
      ...policyWorkerColumns(eb),
    ])
    .where("part.useBy", ">=", today)
    .where("part.useBy", "<=", addDays(today, reminderLead))
    .where("carryOvers.anchor", "<=", today)
    .where("workerCopies.archived", "=", false)
    .$if(workerId !== undefined, (qb) =>
      qb.where("carryOvers.workerId", "=", workerId!),
    )
    .where((eb) =>
      eb.or([
        eb("workerCopies.leavingDate", "is", null),
        eb("workerCopies.leavingDate", ">=", today),
      ]),
    )
    .execute();
  const { policyOf } = await effectivePolicies(db);
  /**
   * The Worker of `row` with their Effective Policy today, where the
   * Type counts against an Entitlement in it: days carried of a Type
   * that no longer counts add to nothing.
   */
  const counting = (row: PartRow) => {
    const policy = policyOf(row);
    const counts = policy.types.some(
      ({ type, settings }) =>
        type.id === row.typeId &&
        byCounting(settings.counting, {
          none: () => false,
          leaveYear: () => true,
          rolling: () => false,
          occasion: () => false,
          arrival: () => false,
        }),
    );
    return counts
      ? {
          workerId: row.workerId,
          startDate: row.startDate,
          serviceDate: row.serviceDate,
          leavingDate: row.leavingDate,
          policy,
        }
      : undefined;
  };
  // Each part by what it is however many Carry-overs it has passed into:
  // its Worker, Type, protecting Type (none for ordinary days), use-by
  // date and the year it came from, the Carry-over it began in first. The
  // latest is the one reminded, unless one is already.
  const chains = new Map<string, PartRow[]>();
  rows.sort(
    (a, b) =>
      a.anchor.localeCompare(b.anchor) ||
      a.carryOverId.localeCompare(b.carryOverId) ||
      Number(a.tier ?? 3) - Number(b.tier ?? 3) ||
      (a.partId ?? "").localeCompare(b.partId ?? ""),
  );
  for (const row of rows) {
    const key = chainKeyOf(row).join(" ");
    chains.set(key, [...(chains.get(key) ?? []), row]);
  }
  const nearing: Candidate[] = [];
  for (const chain of chains.values()) {
    const latest = chain.at(-1)!;
    if (Number(latest.days ?? latest.minutes ?? 0) <= 0) continue;
    const worker = counting(latest);
    if (!worker) continue;
    nearing.push({
      ...worker,
      carryOverId: latest.carryOverId,
      typeId: latest.typeId,
      typeName: latest.typeName,
      lastDay: latest.useBy!,
      carriedFrom: latest.carriedFrom,
      leftIn: carriedYearOf(
        {
          carriedFrom: latest.carriedFrom,
          ...(latest.carriedTo === null ? {} : { carriedTo: latest.carriedTo }),
        },
        latest,
      ),
      ...(latest.tier === null ? {} : { tier: latest.tier }),
      protector:
        latest.protectorTypeId === null
          ? null
          : { id: latest.protectorTypeId, name: latest.protectorName ?? "" },
      reminded: chain.some(({ remindedAt }) => remindedAt !== null),
    });
  }
  return nearing;
}

/**
 * Every part of every Carry-over, Tier parts and those beyond them alike:
 * its Tier or its id, its protecting Type, its use-by date with every
 * extension of it (ADR 0088), as the Carry-over is read with them (none
 * for good), the year its days came from where it says, and its days and
 * reminded mark.
 */
const everyPart = (db: QueryCreator<DB>) =>
  db
    .selectFrom("carryOverTierParts as tierPart")
    .select((eb) => [
      "tierPart.carryOverId",
      eb.ref("tierPart.tier").$castTo<TierNumber | null>().as("tier"),
      eb.val(null).$castTo<string | null>().as("partId"),
      eb.val(null).$castTo<string | null>().as("protectorTypeId"),
      useByWithExtensions(
        sql.ref("tierPart.useBy"),
        sql.ref("tierPart.carryOverId"),
        sql.ref("tierPart.tier"),
        sql`null::text`,
      ).as("useBy"),
      eb.val(null).$castTo<string | null>().as("carriedFrom"),
      "tierPart.days",
      "tierPart.minutes",
      "tierPart.remindedAt",
    ])
    .unionAll((eb) =>
      eb
        .selectFrom("carryOverProtectedDays as other")
        .select((eb) => [
          "other.carryOverId",
          eb.val(null).$castTo<TierNumber | null>().as("tier"),
          eb.ref("other.id").$castTo<string | null>().as("partId"),
          "other.protectorTypeId",
          useByWithExtensions(
            sql.ref("other.useBy"),
            sql.ref("other.carryOverId"),
            sql`null::smallint`,
            sql.ref("other.id"),
          ).as("useBy"),
          "other.carriedFrom",
          "other.days",
          "other.minutes",
          "other.remindedAt",
        ]),
    );

/**
 * A part's stored `useBy` with every extension of it, the part named by
 * its Carry-over and its `tier` or `partId`: none for good.
 */
const useByWithExtensions = (
  useBy: RawBuilder<unknown>,
  carryOverId: RawBuilder<unknown>,
  tier: RawBuilder<unknown>,
  partId: RawBuilder<unknown>,
) => sql<string | null>`(${useBy} + coalesce((
  select sum(extension.extension_days) from carry_over_extensions extension
  where extension.carry_over_id = ${carryOverId}
    and extension.tier is not distinct from ${tier}
    and extension.part_id is not distinct from ${partId}
), 0)::int)`;

/** What a part is however many Carry-overs it has passed into. */
const chainKeyOf = (
  row: Pick<
    PartRow,
    "workerId" | "typeId" | "protectorTypeId" | "useBy" | "carriedFrom"
  >,
) => [
  row.workerId,
  row.typeId,
  row.protectorTypeId ?? "",
  row.useBy,
  row.carriedFrom,
];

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
  // write fixed it again. Ordinary days began in a Tier part of the
  // Carry-over out of the year they came from.
  const { protector, lastDay, carriedFrom, leftIn } = candidate;
  const chain = await trx
    .with("part", everyPart)
    .selectFrom("part")
    .innerJoin("carryOvers", "carryOvers.id", "part.carryOverId")
    .select(["part.carryOverId", "part.tier", "part.partId", "part.remindedAt"])
    .where("carryOvers.workerId", "=", candidate.workerId)
    .where("carryOvers.typeId", "=", candidate.typeId)
    .where(
      "part.protectorTypeId",
      protector ? "=" : "is",
      protector ? protector.id : null,
    )
    .where("part.useBy", "=", lastDay)
    .where(
      (eb) => eb.fn.coalesce("part.carriedFrom", "carryOvers.yearFirstDay"),
      "=",
      carriedFrom,
    )
    .execute();
  // None where a corrected Start date has moved its dates since (ADR 0104).
  if (chain.length === 0) return false;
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
      lastDay,
      ...(protector && { protectedBy: protector.name }),
      // An Inbox from before `carriedFrom` words it by this.
      carriedFromYear: partsOf(carriedFrom).year,
      carriedFrom: { firstDay: leftIn.start, lastDay: leftIn.end },
    },
  } satisfies CarryOverExpiringEvent);
  for (const { carryOverId, tier } of chain) {
    if (tier === null) continue;
    await trx
      .updateTable("carryOverTierParts")
      .set({ remindedAt: sql`now()` })
      .where("carryOverId", "=", carryOverId)
      .where("tier", "=", tier)
      .execute();
  }
  const partIds = chain.flatMap(({ partId }) =>
    partId === null ? [] : [partId],
  );
  if (partIds.length > 0) {
    await trx
      .updateTable("carryOverProtectedDays")
      .set({ remindedAt: sql`now()` })
      .where("id", "=", sql<string>`any(${partIds}::text[])`)
      .execute();
  }
  return true;
}

/**
 * How many of `candidate`'s days are unused on its last day, as the
 * Entitlement of the Leave year its Carry-over counts in uses them on
 * `today`: soonest to lapse first (ADR 0085), a first Tier part's days as
 * its Carry-over's days carried, a second's as its part beside its
 * Protected days. A part that outlasts that
 * year passes into the next unused, and is used there before its date by
 * the next year's Standing Time off, soonest to lapse first, as a part
 * passing through. None where it can't be found, or has passed already.
 * In the unit the Type counts in today, minutes in hours, a Carry-over
 * fixed in the other converted at the average working day.
 */
async function unusedOf(
  db: Kysely<DB>,
  candidate: Candidate,
  today: string,
): Promise<{ unit: DayUnit; unused: number }> {
  const { workerId, typeId, policy, protector, lastDay } = candidate;
  const counting = policy.types.flatMap(({ type, settings }) =>
    type.id === typeId
      ? byCounting(settings.counting, {
          none: () => [],
          leaveYear: (perYear) => [perYear],
          rolling: () => [],
          occasion: () => [],
          arrival: () => [],
        })
      : [],
  )[0];
  const unit = counting?.unit ?? "days";
  const none = { unit, unused: 0 };
  const allowance = counting?.allowance;
  const everyCarryOver = await readCarryOvers(db, [workerId]);
  const carryOvers = everyCarryOver.filter(
    (carryOver) => carryOver.typeId === typeId,
  );
  const carryOver = carryOvers.find(({ id }) => id === candidate.carryOverId);
  if (allowance === undefined || !carryOver) return none;
  const leaveYears = leaveYearsOf({
    leaveYear: policy.leaveYear,
    startDate: candidate.startDate,
    carryOvers: everyCarryOver,
  });
  const leaveYear = leaveYearHolding(leaveYears, carryOver.anchor);
  const { bounds } = leaveYear;
  const { bounds: next } = leaveYearAfter(leaveYears, bounds);
  const reads = createTimeOffReads(db, SYSTEM, announcesNothing);
  const [days, pausing, adjustments, held, { standardDay, averageOn }] =
    await Promise.all([
      reads.standingDays(
        workerId,
        bounds.start,
        lastDay > bounds.end ? lastDay : bounds.end,
        today,
      ),
      // What pauses its Accrual, a closed year's by the list its
      // Carry-over stored (ADR 0097, ADR 0098).
      reads.standingTimeOff(workerId, bounds.start, bounds.end),
      readAdjustments(db, [workerId]),
      readHeldHolidays(db, [workerId]),
      averageDaysOf(db, workerId, today),
    ]);
  const ofType = days
    .filter((day) => day.typeId === typeId)
    .map(dayInUnit(unit));
  const holidays = held.get(workerId);
  const floatingInto = holidays && floatingOf(policy, holidays);
  const entitlement = entitlementOf({
    allowance,
    steps: counting?.steps,
    accrual: counting?.accrual ?? null,
    paused: { by: counting?.pausedBy ?? [], pieces: pausing },
    waitingPeriod: waitingPeriodIn(counting?.waitingPeriod),
    bounds,
    cutFrom: leaveYear.cutFrom,
    employment: {
      startDate: candidate.startDate,
      serviceDate: candidate.serviceDate,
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
  const isPart = (part: {
    protectorTypeId: string | null;
    useBy: string | null;
    carriedFrom?: string;
  }) =>
    part.protectorTypeId === (protector?.id ?? null) &&
    part.useBy === lastDay &&
    (part.carriedFrom ?? carryOver.yearFirstDay) === candidate.carriedFrom;
  if (lastDay <= bounds.end) {
    // A first Tier's days are its Carry-over's days carried; a second's
    // a part of their own, beside its Protected days (ADR 0088).
    if (candidate.tier === 1) {
      return { unit, unused: entitlement.uses?.[index]?.unused ?? 0 };
    }
    const partIndex = (inUnit.parts ?? []).findIndex(isPart);
    if (partIndex < 0) return none;
    return {
      unit,
      unused: entitlement.partUses?.[index]?.[partIndex]?.unused ?? 0,
    };
  }
  // It outlasts the year: what passes into the next, used there first.
  const passing = passingOf(
    entitlement.carryOvers ?? [],
    entitlement,
    leaveYear,
  );
  const into: CarryOver = {
    ...inUnit,
    id: "next",
    yearFirstDay: bounds.start,
    yearLastDay: bounds.end,
    anchor: next.start,
    days: 0,
    parts: passing.map(({ unused, ...passed }) => ({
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
  const passedIndex = into.parts!.findIndex(isPart);
  const unused =
    passedIndex < 0 ? 0 : (partUses[0]?.[passedIndex]?.unused ?? 0);
  // Paused days cut an open year's own by a fraction, which its end rounds
  // up to the half day or minute (ADR 0098), and so what passes on.
  const parts = unit === "hours" ? 1 : 2;
  return { unit, unused: Math.ceil(unused * parts - 1e-9) / parts };
}
