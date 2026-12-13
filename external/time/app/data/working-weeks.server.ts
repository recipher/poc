// Time's Copy of Entities' Working weeks (ADR 0053), which counting and the
// calendars read, and what `receive` does with a `Working week …` Event:
// applies it to the Copy by version and Recounts the Time off to come of
// that Country's Workers (ADR 0066).
import type { WorkingWeekAnnouncedEvent, WorkingWeekEvent } from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { IsoWeekday } from "../lib/days.ts";
import { standingStates } from "../lib/time-off.ts";
import { heldWorkingWeek } from "../lib/working-days.ts";
import {
  beforeCalendarChange,
  recount,
  systemCauses,
} from "./recount.server.ts";

/**
 * The Working week of `country`, from the Copies (`heldWorkingWeek`): its
 * `days`, removed or not, else Monday to Friday.
 */
export async function workingWeekOf(
  on: Kysely<DB>,
  country: string,
): Promise<readonly IsoWeekday[]> {
  return heldWorkingWeek(
    await on
      .selectFrom("workingWeekCopies")
      .select(["id", "days", "version"])
      .where("country", "=", country)
      .execute(),
  );
}

/**
 * Applies a `Working week added`, `changed` or `announced` Event to
 * `working_week_copies` with `applyToCopy`: a higher `version` wins, so a
 * repeat or a late, older one changes nothing, and a removed one is kept.
 *
 * In the same transaction, when the Event is newer than the Copy and moves
 * the Country's Working week (`workingWeekOf` before and after), it first
 * writes the Open Absence of the Country's Workers with Standing Time off
 * still to come up to `today` by the Working week as it was, then applies
 * it and Recounts their Time off, with the cause `Working week changed`. One
 * that changes no day only applies.
 */
export async function receiveWorkingWeek(
  db: Kysely<DB>,
  event: WorkingWeekEvent | WorkingWeekAnnouncedEvent,
  today: string,
): Promise<void> {
  const { id, country, days, removed, version } = event.detail.workingWeek;
  await db.transaction().execute(async (trx) => {
    const copies = await trx
      .selectFrom("workingWeekCopies")
      .select(["id", "days", "version"])
      .where("country", "=", country)
      .forUpdate()
      .execute();
    const held = copies.find((copy) => copy.id === id);
    if (held && held.version >= version) return;
    const before = heldWorkingWeek(copies);
    const after = heldWorkingWeek([
      ...copies.filter((copy) => copy.id !== id),
      { id, days: days as IsoWeekday[], version },
    ]);
    const moved = before.join() !== after.join();
    const workerIds = moved ? await standingWorkers(trx, country, today) : [];
    await beforeCalendarChange(trx, workerIds, today);
    await applyToCopy<DB, "workingWeekCopies">(trx, "workingWeekCopies", {
      id,
      country,
      days,
      removed,
      version,
    });
    await recount(trx, workerIds, today, systemCauses.workingWeekChanged);
  });
}

/**
 * The ids of `country`'s Workers with Standing Time off still running
 * after `today`, Open Absence included.
 */
async function standingWorkers(
  on: Kysely<DB>,
  country: string,
  today: string,
): Promise<string[]> {
  return (
    await on
      .selectFrom("timeOff")
      .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
      .select("timeOff.workerId")
      .distinct()
      .where("workerCopies.country", "=", country as Country)
      .where("timeOff.state", "in", standingStates)
      .where((eb) =>
        eb.or([
          eb("timeOff.lastDay", "is", null),
          eb("timeOff.lastDay", ">", today),
        ]),
      )
      .execute()
  ).map(({ workerId }) => workerId);
}
