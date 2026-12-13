// Time's side of receiving Holidays' Events: each Country-year snapshot
// (ADR 0055) replaces Time's Copy of that Country-year, and Recounts the
// Time off to come of that Country's Workers (ADR 0066). `receive`
// (`receive.server.ts`) hands it Holidays' Events.
import type { CountryYearSnapshotEvent } from "@poc/events";
import { applyCountryYear } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { standingStates } from "../lib/time-off.ts";
import {
  beforeCalendarChange,
  recount,
  systemCauses,
} from "./recount.server.ts";

/**
 * Applies a `Holidays changed` or `Holidays announced` snapshot to
 * `holiday_country_years` with `applyCountryYear`: a higher `version`
 * replaces the Country-year whole, so a duplicate or a late, older
 * snapshot changes nothing, and none is ever deleted. `Sync finished`
 * never reaches it: `subscriberHandler` acknowledges it. It clears no
 * cached list: who may see a Worker doesn't hang on Holidays.
 *
 * In the same transaction, when the snapshot is newer than the Copy's, it
 * first writes the Open Absence of the Country's Workers up to `today` by
 * the Holidays as they were, then applies it and Recounts their Standing
 * Time off with days after `today` that touch the year, with the cause
 * `Holiday changed`. A snapshot that changes no count, announced or not,
 * changes no Time off.
 */
export async function receiveHolidays(
  db: Kysely<DB>,
  event: CountryYearSnapshotEvent,
  today: string,
): Promise<void> {
  const { country, year, version, holidays } = event.detail;
  await db.transaction().execute(async (trx) => {
    const held = await trx
      .selectFrom("holidayCountryYears")
      .select("version")
      .where("country", "=", country)
      .where("year", "=", year)
      .forUpdate()
      .executeTakeFirst();
    if (held && held.version >= version) return;
    const workerIds = (
      await trx
        .selectFrom("timeOff")
        .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
        .select("timeOff.workerId")
        .distinct()
        .where("workerCopies.country", "=", country as Country)
        .where("timeOff.state", "in", standingStates)
        .where("timeOff.firstDay", "<=", `${year}-12-31`)
        .where((eb) =>
          eb.or([
            eb("timeOff.lastDay", "is", null),
            eb.and([
              eb("timeOff.lastDay", ">", today),
              eb("timeOff.lastDay", ">=", `${year}-01-01`),
            ]),
          ]),
        )
        .execute()
    ).map(({ workerId }) => workerId);
    await beforeCalendarChange(trx, workerIds, today);
    const applied = await applyCountryYear<DB, "holidayCountryYears">(
      trx,
      "holidayCountryYears",
      {
        country,
        year,
        version,
        holidays,
      },
    );
    if (applied) {
      await recount(trx, workerIds, today, systemCauses.holidayChanged);
    }
  });
}
