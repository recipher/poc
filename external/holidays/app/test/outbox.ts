import type { CountryYearSnapshotDetail } from "@poc/events";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/** The Events in `db`'s outbox, oldest first. */
export function outbox(db: Kysely<DB>) {
  return db
    .selectFrom("outbox")
    .select(["source", "detailType", "detail"])
    .orderBy("id")
    .execute();
}

/**
 * The `Holidays changed` snapshots in `db`'s outbox of `country`'s `year`,
 * oldest first, as their `detail`s.
 */
export async function snapshotsOf(
  db: Kysely<DB>,
  country: string,
  year: number,
): Promise<CountryYearSnapshotDetail[]> {
  return (await outbox(db))
    .filter(({ detailType }) => detailType === "Holidays changed")
    .map(({ detail }) => detail as CountryYearSnapshotDetail)
    .filter((detail) => detail.country === country && detail.year === year);
}
