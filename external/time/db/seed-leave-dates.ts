import type { Kysely } from "kysely";
import type { MockInstance } from "vitest";

import { seedOccasionLeave } from "./seed-occasion-leave.ts";
import { seedParentalLeave } from "./seed-parental-leave.ts";
import { seedRecords } from "./seed-records.ts";
import { seedRollingLeave } from "./seed-rolling-leave.ts";
import { seedTimesheets } from "./seed-timesheets.ts";
import { seedWorkingPatterns } from "./seed-working-patterns.ts";
import type { DB } from "./types.ts";

class Undo extends Error {}

/**
 * Seeds Time's own records up through Occasion and Rolling leave on `today`
 * (Copies are already in the test database), then undoes the transaction.
 */
export async function seededLeaveOn(
  owner: Kysely<DB>,
  warn: MockInstance,
  today: string,
) {
  const wrote = { occasions: 0, leave: 0, adjustments: 0 };
  await owner
    .transaction()
    .execute(async (trx) => {
      const db = trx as Kysely<DB>;
      await seedRecords(db, today);
      await seedParentalLeave(db, today);
      await seedTimesheets(db, today);
      await seedWorkingPatterns(db, today);
      await seedOccasionLeave(db, today);
      await seedRollingLeave(db, today);
      wrote.occasions = (
        await trx.selectFrom("occasions").select("id").execute()
      ).length;
      wrote.leave = (
        await trx
          .selectFrom("timeOff")
          .innerJoin("types", "types.id", "timeOff.typeId")
          .select("timeOff.id")
          .where("types.name", "in", [
            "Carer’s leave",
            "Short-term care leave",
            "FMLA leave",
            "Prenatal leave",
          ])
          .where("timeOff.state", "=", "approved")
          .execute()
      ).length;
      wrote.adjustments = (
        await trx.selectFrom("rollingAdjustments").select("id").execute()
      ).length;
      throw new Undo();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Undo)) throw error;
    });
  return {
    ...wrote,
    leftOut: warn.mock.calls
      .map(([line]) => String(line))
      .filter((line) =>
        /Occasion|Íñigo|Rolling|Oliver's Adj|Marcus's|Policy/.test(line),
      ),
  };
}
