// Time's Copy of Holidays' Working weeks, as counting and the calendars read
// it. What writes it is `working-weeks.server.ts`.
import type { IsoWeekday } from "@poc/ui/lib/working-weeks";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { heldWorkingWeek } from "../lib/working-days.ts";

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
