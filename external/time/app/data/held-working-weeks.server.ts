import type { IsoWeekday } from "@poc/ui/lib/working-weeks";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { heldWorkingWeek } from "../lib/working-days.ts";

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
