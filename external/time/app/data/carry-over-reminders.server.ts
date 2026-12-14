// The reminder (ADR 0074): a Worker is told once, 28 days before carried
// days would lapse, how many and by when. The job's handler sends them
// from a window by `remindCarryOvers`, after making the missing
// Carry-overs; the Inbox does the rest.
import { newId, SYSTEM } from "@poc/db";
import {
  carryOverExpiringDetailType,
  timeSource,
  type CarryOverExpiringEvent,
  type TimeEvent,
} from "@poc/events";
import { addToOutbox, type Publisher } from "@poc/events/server";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { carriedUseOf, expiryDateOf } from "../lib/carry-overs.ts";
import { addDays } from "../lib/days.ts";
import { readCarryOvers } from "./carry-overs.server.ts";
import { lockWorker } from "./time-off-core.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";

/** How many days before its expiry date a Carry-over is reminded. */
export const reminderLead = 28;

/** Reading Time off for a reminder announces nothing. */
const announcesNothing: Publisher<TimeEvent> = {
  publish: () =>
    Promise.reject(new Error("Reading Time off announces nothing")),
};

/** A Carry-over that may be due a reminder, with its Type's name. */
interface Candidate {
  id: string;
  workerId: string;
  typeId: string;
  typeName: string;
  anchor: string;
  expiryDate: string;
}

/**
 * Sends the reminders due on `today`: for every Carry-over within
 * `reminderLead` days of its expiry date, not yet expired and not yet
 * reminded, of a Worker in use who hasn't left, whose carried days some
 * would lapse, counting all Standing Time off of its Type from its anchor
 * up to and including the expiry date (Requested included) as use, puts
 * a `Carry-over expiring` Event by System in the outbox and sets its
 * `reminded_at`, in one transaction under the Worker's lock (ADR 0067).
 * Setting `reminded_at` is no Change. A deficit, nothing carried and days
 * that never expire are never reminded; one reminded is never reminded
 * again, even fixed again. Resolves to how many it reminded. A Carry-over's
 * failure is logged and the rest carry on; then it rejects, so that the
 * run shows, and the next run reminds it.
 */
export async function remindCarryOvers(
  db: Kysely<DB>,
  today: string,
): Promise<number> {
  const rows = await db
    .selectFrom("carryOvers")
    .innerJoin("workerCopies", "workerCopies.id", "carryOvers.workerId")
    .innerJoin("types", "types.id", "carryOvers.typeId")
    .select([
      "carryOvers.id",
      "carryOvers.workerId",
      "carryOvers.typeId",
      "types.name as typeName",
      "carryOvers.anchor",
      "carryOvers.expiryMonths",
    ])
    .where("carryOvers.remindedAt", "is", null)
    .where("carryOvers.days", ">", sql<string>`0`)
    .where("carryOvers.expiryMonths", "is not", null)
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
  const due = rows.flatMap((row): Candidate[] => {
    const expiryDate = expiryDateOf(row.anchor, row.expiryMonths);
    if (expiryDate === null) return [];
    if (today > expiryDate || today < addDays(expiryDate, -reminderLead)) {
      return [];
    }
    return [{ ...row, expiryDate }];
  });
  let reminded = 0;
  let failed = 0;
  for (const candidate of due) {
    try {
      const sent = await db
        .transaction()
        .execute((trx) => remindCarryOver(trx, candidate, today));
      if (sent) reminded += 1;
    } catch (error) {
      console.error(`Couldn't remind Carry-over ${candidate.id}`, error);
      failed += 1;
    }
  }
  if (failed > 0) {
    throw new Error(
      `Couldn't remind ${failed} Carry-over${failed === 1 ? "" : "s"}, after reminding ${reminded}: the next run reminds them.`,
    );
  }
  return reminded;
}

/**
 * Reminds `candidate` in `trx` under its Worker's lock, if it's still not
 * reminded and some of its carried days would lapse: resolves to whether
 * it did.
 */
async function remindCarryOver(
  trx: Transaction<DB>,
  candidate: Candidate,
  today: string,
): Promise<boolean> {
  await lockWorker(trx, candidate.workerId);
  // As it is now, under the lock: another run may have reminded it, or a
  // write fixed it again.
  const { remindedAt } = await trx
    .selectFrom("carryOvers")
    .select("remindedAt")
    .where("id", "=", candidate.id)
    .executeTakeFirstOrThrow();
  if (remindedAt !== null) return false;
  const carryOver = (await readCarryOvers(trx, [candidate.workerId])).find(
    ({ id }) => id === candidate.id,
  );
  if (!carryOver) return false;
  const reads = createTimeOffReads(trx, SYSTEM, announcesNothing);
  const days = await reads.standingDays(
    candidate.workerId,
    candidate.anchor,
    candidate.expiryDate,
    today,
  );
  const { unused } = carriedUseOf(carryOver, days, today);
  if (unused <= 0) return false;
  await addToOutbox(trx, {
    source: timeSource,
    detailType: carryOverExpiringDetailType,
    detail: {
      id: newId(),
      by: SYSTEM,
      carryOverId: candidate.id,
      workerId: candidate.workerId,
      typeId: candidate.typeId,
      typeName: candidate.typeName,
      unusedDays: unused,
      lastDay: candidate.expiryDate,
    },
  } satisfies CarryOverExpiringEvent);
  await trx
    .updateTable("carryOvers")
    .set({ remindedAt: sql`now()` })
    .where("id", "=", candidate.id)
    .execute();
  return true;
}
