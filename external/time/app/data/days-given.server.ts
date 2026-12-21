/**
 * The day each day of Time off was given (ADR 0100), which notice is
 * judged from: held per run of a piece's dates, every day of its span,
 * counted or not, in one run.
 */
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { addDays } from "../lib/days.ts";

/** A run of a piece of Time off's days, all given on one day. */
export interface DaysGiven {
  timeOffId: string;
  firstDay: string;
  /** Its last day, or `null` for Open Absence's days still to come. */
  lastDay: string | null;
  /** The day these days were given: Time's today when they were. */
  givenOn: string;
}

/** Later than any day: a run with no last day runs to it. */
const never = "9999-12-31";

/** A `time_off` row's `created_at`, as its UTC date. */
const createdDate = sql<string>`to_char(created_at at time zone 'UTC', 'YYYY-MM-DD')`;

/**
 * The runs of days given of the Time off with `ids`, by piece, then first
 * day, read on `on`. A piece the server a deploy behind wrote has none
 * stored (ADR 0012): it reads as wholly given on the UTC date of its
 * `created_at`, as Time off from before the day given was does.
 */
export async function readDaysGiven(
  on: Kysely<DB>,
  ids: readonly string[],
): Promise<DaysGiven[]> {
  if (ids.length === 0) return [];
  const stored = await on
    .selectFrom("timeOffGiven")
    .select(["timeOffId", "firstDay", "lastDay", "givenOn"])
    .where("timeOffId", "in", ids)
    .execute();
  const held = new Set(stored.map(({ timeOffId }) => timeOffId));
  const missing = ids.filter((id) => !held.has(id));
  const fallback =
    missing.length === 0
      ? []
      : await on
          .selectFrom("timeOff")
          .select([
            "id as timeOffId",
            "firstDay",
            "lastDay",
            createdDate.as("givenOn"),
          ])
          .where("id", "in", missing)
          .execute();
  return [...stored, ...fallback].sort(
    (a, b) =>
      a.timeOffId.localeCompare(b.timeOffId) ||
      a.firstDay.localeCompare(b.firstDay),
  );
}

/** The span of a piece of Time off's dates, with no last day while Open. */
interface Span {
  firstDay: string;
  lastDay: string | null;
}

/**
 * Gives every day of new Time off with `id`, over `span`, on `today`, in
 * `trx`: call it on the write that asks for or records it.
 */
export async function giveNewDays(
  trx: Transaction<DB>,
  id: string,
  { firstDay, lastDay }: Span,
  today: string,
): Promise<void> {
  await trx
    .insertInto("timeOffGiven")
    .values({ timeOffId: id, firstDay, lastDay, givenOn: today })
    .execute();
}

/**
 * Moves the days given of the Time off with `id` from the span `before`
 * to `after`, on `today`, in `trx`: the days it still covers keep the day
 * they were given, the days it newly covers are given `today`, and the
 * days it no longer covers are gone. Call it on every write that changes
 * its dates. A piece the server a deploy behind wrote, with none stored,
 * had `before` given on the UTC date of its `created_at`.
 */
export async function moveDaysGiven(
  trx: Transaction<DB>,
  id: string,
  before: Span,
  after: Span,
  today: string,
): Promise<void> {
  const stored = await trx
    .selectFrom("timeOffGiven")
    .select(["timeOffId", "firstDay", "lastDay", "givenOn"])
    .where("timeOffId", "=", id)
    .orderBy("firstDay")
    .execute();
  const was =
    stored.length > 0
      ? stored
      : [{ timeOffId: id, ...before, givenOn: await createdOn(trx, id) }];
  const runs = runsFor(
    was,
    { firstDay: after.firstDay, lastDay: after.lastDay ?? never },
    today,
  );
  await trx.deleteFrom("timeOffGiven").where("timeOffId", "=", id).execute();
  await trx
    .insertInto("timeOffGiven")
    .values(runs.map((run) => ({ timeOffId: id, ...run })))
    .execute();
}

/** The UTC date the Time off with `id` was created on. */
const createdOn = async (on: Kysely<DB>, id: string) =>
  (
    await on
      .selectFrom("timeOff")
      .select(createdDate.as("givenOn"))
      .where("id", "=", id)
      .executeTakeFirstOrThrow()
  ).givenOn;

/**
 * The runs of the span `firstDay` to `lastDay` given the runs `was`: each
 * kept where the span still covers it, the rest given on `today`, runs
 * side by side given on one day joined.
 */
function runsFor(
  was: readonly DaysGiven[],
  { firstDay, lastDay }: { firstDay: string; lastDay: string },
  today: string,
): Omit<DaysGiven, "timeOffId">[] {
  const kept = was
    .map((run) => ({
      firstDay: run.firstDay > firstDay ? run.firstDay : firstDay,
      lastDay:
        (run.lastDay ?? never) < lastDay ? (run.lastDay ?? never) : lastDay,
      givenOn: run.givenOn,
    }))
    .filter((run) => run.firstDay <= run.lastDay)
    .sort((a, b) => a.firstDay.localeCompare(b.firstDay));
  const runs: { firstDay: string; lastDay: string; givenOn: string }[] = [];
  const add = (run: (typeof runs)[number]) => {
    const last = runs.at(-1);
    if (
      last &&
      last.givenOn === run.givenOn &&
      addDays(last.lastDay, 1) === run.firstDay
    ) {
      last.lastDay = run.lastDay;
    } else runs.push({ ...run });
  };
  let from = firstDay;
  for (const run of kept) {
    if (run.firstDay > from) {
      add({
        firstDay: from,
        lastDay: addDays(run.firstDay, -1),
        givenOn: today,
      });
    }
    add(run);
    if (run.lastDay === never) return withEnds(runs);
    from = addDays(run.lastDay, 1);
  }
  if (from <= lastDay) add({ firstDay: from, lastDay, givenOn: today });
  return withEnds(runs);
}

/** Runs as stored: one running to `never` has no last day. */
const withEnds = (
  runs: readonly { firstDay: string; lastDay: string; givenOn: string }[],
) =>
  runs.map((run) => ({
    ...run,
    lastDay: run.lastDay === never ? null : run.lastDay,
  }));
