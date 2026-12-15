// The Timesheet reminders (ADR 0079): a Worker whose Timesheet is Required
// is reminded once of each day that turns Missing. `TimeTimesheetReminderJob`
// sends them by `remindTimesheets`, then drains the outbox; the Inbox does
// the rest. A Missing day has no row of its own to mark, so the days
// reminded are kept in `timesheet_reminders`, never deleted.
import { newId, SYSTEM } from "@poc/db";
import {
  timeSource,
  timesheetMissingDetailType,
  type TimesheetMissingEvent,
} from "@poc/events";
import { addToOutbox } from "@poc/events/server";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { addDays } from "../lib/days.ts";
import { effectivePolicy } from "../lib/effective-policy.ts";
import { lastDayGone } from "../lib/missing-days.ts";
import { announcesNothing, eachApart } from "./carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimesheetData } from "./timesheet.server.ts";

/** How many days gone a run looks back over: a week. */
export const reminderWindow = 7;

/**
 * Sends the reminders due at `now`: for every Worker in use, not Archived,
 * whose Effective Policy makes their Timesheet Required, the days Missing
 * (`missingDays`) among the `reminderWindow` days gone with no reminder
 * yet, each Worker's in one transaction under their Timesheet lock: a
 * `timesheet_reminders` row per day and one `Timesheet missing` by System
 * carrying them, oldest first, in the outbox. A day reminded is never
 * reminded again, even recorded and emptied; a day older than the window
 * never is. Resolves to how many Workers it reminded. A Worker's failure
 * is logged and the rest carry on; then it rejects, so that the run shows,
 * and the next run reminds them.
 */
export async function remindTimesheets(
  db: Kysely<DB>,
  now: Date,
): Promise<number> {
  const to = lastDayGone(now);
  const since = addDays(to, 1 - reminderWindow);
  const rows = await db
    .selectFrom("workerCopies")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select((eb) => [
      "workerCopies.id",
      "workerCopies.country",
      "workerCopies.accountId",
      eb.fn
        .coalesce("accountCopies.archived", eb.val(false))
        .as("accountArchived"),
    ])
    .where("workerCopies.archived", "=", false)
    .where("workerCopies.startDate", "<=", to)
    .where((eb) =>
      eb.or([
        eb("workerCopies.leavingDate", "is", null),
        eb("workerCopies.leavingDate", ">=", since),
      ]),
    )
    .orderBy("workerCopies.id")
    .execute();
  const policies = createPoliciesData(db, SYSTEM, announcesNothing);
  const [inUse, types] = await Promise.all([
    policies.policiesInUse(),
    policies.listTypes(),
  ]);
  const required = rows.filter(
    (worker) =>
      effectivePolicy({
        policies: inUse,
        types,
        worker,
        accountArchived: worker.accountArchived,
      }).timesheet.timesheet.state === "required",
  );
  return eachApart(
    db,
    required,
    async (trx, { id }) => ((await remindWorker(trx, id, now, since)) ? 1 : 0),
    {
      failure: ({ id }) => `Couldn't remind Worker ${id} of Missing days`,
      summary: (failed, reminded) =>
        `Couldn't remind ${failed} Worker${failed === 1 ? "" : "s"} of Missing days, after reminding ${reminded}: the next run reminds them.`,
    },
  );
}

/**
 * Reminds the Worker with `workerId` in `trx`, under their Timesheet lock,
 * of their days Missing at `now` from `since` with no reminder yet:
 * resolves to whether there were any.
 */
async function remindWorker(
  trx: Transaction<DB>,
  workerId: string,
  now: Date,
  since: string,
): Promise<boolean> {
  // As saves take it: a day saved meanwhile is read as saved.
  await sql`select pg_advisory_xact_lock(hashtext(${`timesheet:${workerId}`}))`.execute(
    trx,
  );
  const missing = await createTimesheetData(
    trx,
    SYSTEM,
    announcesNothing,
  ).missingDays(workerId, now, since);
  if (missing.length === 0) return false;
  const reminded = new Set(
    (
      await trx
        .selectFrom("timesheetReminders")
        .select("date")
        .where("workerId", "=", workerId)
        .where("date", "in", missing)
        .execute()
    ).map(({ date }) => date),
  );
  const dates = missing.filter((date) => !reminded.has(date));
  if (dates.length === 0) return false;
  await trx
    .insertInto("timesheetReminders")
    .values(dates.map((date) => ({ workerId, date })))
    .execute();
  await addToOutbox(trx, {
    source: timeSource,
    detailType: timesheetMissingDetailType,
    detail: { id: newId(), by: SYSTEM, workerId, dates },
  } satisfies TimesheetMissingEvent);
  return true;
}
