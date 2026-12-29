// What saving a Type's settings does where it comes into or out of calendar
// days, or changes its Day count (ADR 0119): counts its Time off again in
// every Leave year still open, days gone included, and leaves the ended ones
// alone, closed by a Carry-over or not; per Rolling period, which today's Policy judges whatever year it
// holds (ADR 0103), all of it. The one Recount but a Working pattern's that
// reaches days gone. Its Adjustments and Carry-overs convert when they're read.
import { SYSTEM } from "@poc/db";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { countsAlike, dayCountColumns, dayCountOf } from "../lib/day-counts.ts";
import { dayNumber, isoOf, endless } from "../lib/days.ts";
import {
  countsRollingIn,
  type LayerAddress,
  stackOf,
} from "../lib/effective-policy.ts";
import { leaveYearUnitOf } from "../lib/policies.ts";
import {
  type CountedDay,
  countOpenAbsence,
  countTimeOffIn,
  standingStates,
} from "../lib/time-off.ts";
import { countsEveryDay } from "../lib/unit-facts.ts";
import { workersUnder } from "./affected-workers.server.ts";
import {
  carryOverCauses,
  fixCarryOversAgain,
} from "./carry-overs-fixed-again.server.ts";
import {
  type TimeOffCountedIn,
  policiesCountedIn,
  type CountedUntil,
  type CountedYears,
  readCountedYears,
} from "./counted-in.server.ts";
import { endedForGood } from "./ended-years.server.ts";
import type { Policy } from "./policies-data.ts";
import {
  beforeCalendarChange,
  type RecountCause,
  systemCauses,
} from "./recount.server.ts";
import { countedThrough } from "./standing-time-off.server.ts";
import {
  announceChanged,
  calendarFor,
  countedOf,
  countedRows,
  lockWorkers,
  minutesOf,
  spansOf,
  standingWithin,
  totalOf,
  writtenColumns,
} from "./time-off-core.server.ts";

/** An edit of what one Policy says of one Type, by the Policies in use. */
export interface TypeEdit {
  before: readonly Policy[];
  after: readonly Policy[];
  /** The layer it's at. */
  policy: LayerAddress;
  typeId: string;
  today: string;
}

/** What the days of a Type count in, before an edit and after it. */
interface Switch extends Pick<CountedYears, "closed"> {
  was: TimeOffCountedIn;
  is: TimeOffCountedIn;
}

/** The Workers whose days of a Type an edit counts otherwise, some or all. */
export interface Switched extends Switch {
  workerIds: string[];
  /** What their ended Leave years counted in until now, where it isn't kept already. */
  ended: CountedUntil[];
  /** Everything kept of what their ended Leave years counted in, `ended` too. */
  until: readonly CountedUntil[];
}

/**
 * Stores `edit` by `store`, in `trx`, and counts again, on its `today`, the
 * Standing Time off of its Type that counts otherwise with it: each day of it,
 * gone or to come, that isn't in a Leave year that has ended (`endedForGood`),
 * or is per Rolling period. What those ended ones counted in is kept, for
 * what's read, entered or counted again in them later. Leave for an Arrival or an Occasion stays as it is. Time
 * off whose total changes gets its version bumped, an Edited Change by System
 * with the cause `Unit changed` or `Day count changed`, and `Time off changed`
 * in the outbox, keeping its state; one whose total doesn't gets neither, nor
 * does Open Absence, which has no total yet. Where a Type stops counting per
 * Rolling period, its closed Leave years' days count as they closed by again,
 * and their Carry-overs are fixed again by them. Takes the lock of every Worker it
 * counts otherwise for, first, so what they enter meanwhile is counted by one
 * or the other. Resolves to the Workers who had some to count again.
 */
export async function countingAgain(
  trx: Transaction<DB>,
  edit: TypeEdit,
  store: () => Promise<void>,
): Promise<Set<string>> {
  const { workerIds, ended, ...switched } = await switchedBy(trx, edit);
  await lockWorkers(trx, workerIds);
  const holders = await holdersOf(trx, workerIds, edit.typeId);
  await beforeCalendarChange(trx, holders, edit.today);
  await store();
  if (ended.length > 0) {
    await trx.insertInto("countedUntil").values(ended).execute();
  }
  const recounted = new Set<string>();
  for (const workerId of holders) {
    if (await countAgain(trx, workerId, switched, edit)) {
      recounted.add(workerId);
    }
  }
  return recounted;
}

/** The rows of Time off that count as their Type does, and may be counted again. */
const countsAgain = (on: Kysely<DB>, typeId: string) =>
  on
    .selectFrom("timeOff")
    .where("timeOff.typeId", "=", typeId)
    .where("timeOff.state", "in", standingStates)
    // What an Arrival or an Occasion fixed never changes (ADRs 0084, 0103).
    .where("timeOff.arrivalId", "is", null)
    .where("timeOff.occasionId", "is", null);

/** Those of `workerIds` with Standing Time off that counts as the Type does. */
export const holdersOf = async (
  on: Kysely<DB>,
  workerIds: readonly string[],
  typeId: string,
) =>
  (
    await countsAgain(on, typeId)
      .select("timeOff.workerId")
      .distinct()
      .where(
        "timeOff.workerId",
        "=",
        sql<string>`any(${[...workerIds]}::text[])`,
      )
      .orderBy("timeOff.workerId")
      .execute()
  ).map(({ workerId }) => workerId);

/** Which Workers `edit` counts the Type otherwise for, and how it did and does. */
export async function switchedBy(
  on: Kysely<DB>,
  { before, after, policy, typeId, today }: TypeEdit,
): Promise<Switched> {
  const under = await workersUnder(on, policy);
  const rollsOtherwise = under.filter((worker) => {
    const [was, is] = [before, after].map((policies) =>
      countsRollingIn(stackOf(policies, worker), typeId),
    );
    return was !== is;
  });
  const { closed, until } = await readCountedYears(
    on,
    rollsOtherwise.map(({ id }) => id),
  );
  const years: CountedYears = { workers: under, closed, until };
  const [was, is] = [before, after].map((policies) =>
    policiesCountedIn(policies, years),
  ) as [TimeOffCountedIn, TimeOffCountedIn];
  // In an open year, or in one of the ended, which only count otherwise
  // where the Type starts or stops counting per Rolling period.
  const datesOf = (workerId: string) => [
    endless,
    ...closed
      .filter((year) => year.workerId === workerId && year.typeId === typeId)
      .map(({ yearFirstDay }) => yearFirstDay),
    ...until
      .filter((year) => year.workerId === workerId && year.typeId === typeId)
      .map(({ lastDay }) => lastDay),
  ];
  const workerIds = under
    .map(({ id }) => id)
    .filter((workerId) =>
      datesOf(workerId).some(
        (date) =>
          !countsAlike(
            was({ workerId, typeId }, date),
            is({ workerId, typeId }, date),
          ),
      ),
    );
  // Read again for them all, as an open Leave year isn't the only one a
  // switch must know: those closed keep what they closed by.
  const itsYears = await readCountedYears(on, workerIds);
  const itsWas = policiesCountedIn(before, itsYears);
  const endedOn = await endedForGood(
    on,
    { before, after, typeId, today },
    workerIds,
  );
  const ended = [...endedOn].flatMap(([workerId, lastDay]): CountedUntil[] => {
    const already = itsYears.until.some(
      (year) =>
        year.workerId === workerId &&
        year.typeId === typeId &&
        year.lastDay >= lastDay,
    );
    if (already) return [];
    const { unit, dayCount } = itsWas({ workerId, typeId }, lastDay);
    return [
      {
        workerId,
        typeId,
        lastDay,
        unit: leaveYearUnitOf(unit),
        ...dayCountColumns(dayCountOf({ unit, dayCount })),
      },
    ];
  });
  const kept = [...itsYears.until, ...ended].filter(
    (year) => year.typeId === typeId,
  );
  return {
    workerIds,
    ended,
    until: kept,
    closed: itsYears.closed.filter((year) => year.typeId === typeId),
    was: itsWas,
    is: policiesCountedIn(after, { ...itsYears, until: kept }),
  };
}

/**
 * `countingAgain`, once stored, for the Worker with `workerId`: resolves to
 * whether they had some to count again.
 */
async function countAgain(
  trx: Transaction<DB>,
  workerId: string,
  { was, is, closed }: Switch,
  { typeId, today }: TypeEdit,
): Promise<boolean> {
  const rows = await countsAgain(trx, typeId)
    .innerJoin("types", "types.id", "timeOff.typeId")
    .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
    .select(writtenColumns.map((column) => `timeOff.${column}` as const))
    .select(["types.name as typeName", "workerCopies.leavingDate"])
    .where("timeOff.workerId", "=", workerId)
    .orderBy("timeOff.id")
    .forUpdate("timeOff")
    .execute();
  const countsWas = (date: string) => was({ workerId, typeId }, date);
  const countsIs = (date: string) => is({ workerId, typeId }, date);
  const switched = (date: string) =>
    !countsAlike(countsWas(date), countsIs(date));
  const cause: RecountCause =
    countsEveryDay(countsWas(endless).unit) ===
    countsEveryDay(countsIs(endless).unit)
      ? systemCauses.dayCountChanged
      : systemCauses.unitChanged;
  const changed: string[] = [];
  let recounted = false;
  for (const { typeName, leavingDate, ...before } of rows) {
    const through = before.lastDay ?? countedThrough(today, leavingDate);
    if (!someDate(before.firstDay, through, switched)) continue;
    recounted = true;
    const calendar = await calendarFor(trx, workerId, before.firstDay, through);
    if (!calendar) continue;
    const held = await countedOf(trx, before.id);
    const fresh =
      before.lastDay === null
        ? countOpenAbsence(
            calendar,
            before,
            through,
            spansOf(
              await standingWithin(
                trx,
                workerId,
                before.firstDay,
                through,
                before.id,
              ),
            ),
            countsIs,
          ).days
        : countTimeOffIn(countsIs, calendar, {
            ...before,
            lastDay: before.lastDay,
          }).days;
    const heldOn = new Map(held.map((day) => [day.date, day]));
    /**
     * A day gone that counted as a Working day, and counts the same now,
     * stays as it was, its length too: no calendar change since reaches it.
     */
    const kept = (day: CountedDay) => {
      const there = heldOn.get(day.date);
      return there &&
        day.date <= today &&
        there.amount === day.amount &&
        !countsEveryDay(countsWas(day.date).unit)
        ? there
        : day;
    };
    const now = [
      ...held.filter(({ date }) => !switched(date)),
      ...fresh.filter(({ date }) => switched(date)).map(kept),
    ].sort((a, b) => (a.date < b.date ? -1 : 1));
    if (JSON.stringify(now) === JSON.stringify(held)) continue;
    const dates = [...held, ...now].map(({ date }) => date).filter(switched);
    await trx
      .deleteFrom("timeOffDays")
      .where("timeOffId", "=", before.id)
      .where("date", "=", sql<string>`any(${dates}::date[])`)
      .execute();
    const rewritten = now.filter(({ date }) => switched(date));
    if (rewritten.length > 0) {
      await trx
        .insertInto("timeOffDays")
        .values(countedRows(before.id, rewritten))
        .execute();
    }
    changed.push(...dates);
    // Open Absence has no total until it ends.
    if (before.lastDay === null) continue;
    const [beforeDays, afterDays] = [totalOf(held), totalOf(now)];
    const beforeMinutes = minutesOf(held);
    if (afterDays === beforeDays && minutesOf(now) === beforeMinutes) continue;
    const after = await trx
      .updateTable("timeOff")
      .set({
        version: sql<number>`version + 1`,
        updatedAt: sql<Date>`now()`,
        updatedBy: SYSTEM,
      })
      .where("id", "=", before.id)
      .returning(writtenColumns)
      .executeTakeFirstOrThrow();
    await announceChanged(trx, SYSTEM, {
      before,
      beforeDays,
      after,
      afterDays,
      typeName,
      reason: cause,
      beforeMinutes,
    });
  }
  // A closed year's days only change where it starts to count per Rolling
  // period, whose Carry-overs `fixCarryOversAgain` then leaves alone, or stops.
  const inClosed = changed
    .filter((date) =>
      closed.some(
        (year) =>
          year.workerId === workerId &&
          year.yearFirstDay <= date &&
          year.yearLastDay >= date,
      ),
    )
    .sort();
  if (inClosed.length === 0) return recounted;
  await fixCarryOversAgain(trx, {
    workerId,
    from: inClosed[0]!,
    to: inClosed.at(-1)!,
    cause: carryOverCauses.timeOffChanged,
    today,
  });
  return recounted;
}

/** Whether `is` says so of a date from `from` to `to`. */
function someDate(from: string, to: string, is: (date: string) => boolean) {
  for (let day = dayNumber(from); day <= dayNumber(to); day++) {
    if (is(isoOf(day))) return true;
  }
  return false;
}
