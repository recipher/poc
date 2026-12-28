// Files' reminders (ADR 0116), which its hourly job announces as `files_app`,
// each once: the mark that one went commits with its Event (ADR 0074), and is
// no Change. Each looks for what's inside its window and not yet reminded,
// never for what's due this hour, so that the next run makes up one that was
// missed. Its row is locked before it's asked about again, as whatever would
// call a reminder off locks it too.
import type { UserLister } from "@poc/fga";
import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import { daysAfter, ukDateOf } from "../lib/file-kinds.ts";
import { expiringWithin } from "../lib/to-do.ts";
import { isAnswered } from "./answers.server.ts";
import {
  copiesLeft,
  copyHolders,
  type CopyHolder,
  isDone,
  reachable,
} from "./deleting-copies.server.ts";
import { lockFileRequest } from "./file-request-status.server.ts";
import {
  announceCopiesUnanswered,
  announceExpiring,
  announceFileRequestReminder,
  announceReportUnanswered,
} from "./files-events.server.ts";
import { overdue } from "./file-requests.server.ts";
import { sidesOf } from "./openers.server.ts";
import { each } from "./retention.server.ts";
import { asTeamsMove, checkTeam } from "./team-now.server.ts";
import { collected } from "./transfer-reads.server.ts";
import { lockTransfer } from "./transfer-status.server.ts";
import { reported } from "./visibility.server.ts";

const hour = 60 * 60 * 1000;
const day = 24 * hour;

/** How many days before a File request is due its Counterparty is reminded. */
const dueSoonWithin = 2;

/** How long a Report waits for its answer before its reminder. */
const reportWait = 24 * hour;

/** How many days someone has to answer for their copies before theirs. */
const copiesWait = 2;

/**
 * How many days late a reminder of what has no end of its own may still go:
 * long enough to make up for Maintenance or failed runs, but not to tell
 * everyone of what's long past when the job first runs. The other two end
 * when it's due, or expires.
 */
export const lateBy = 7;

/**
 * Reminds the Counterparty of each Open File request due within 2 days, in UK
 * time, that nothing has answered, but for one made, or moved to that date,
 * with less than that to go: how many it was.
 */
export async function remindOfRequestsDueSoon(
  db: Kysely<DB>,
  now: Date,
): Promise<number> {
  const today = ukDateOf(now);
  const due = (from: Kysely<DB>) =>
    from
      .selectFrom("fileRequests")
      .select("id")
      .where("status", "=", "open")
      .where("dueOn", ">=", today)
      .where("dueOn", "<=", daysAfter(today, dueSoonWithin))
      .where("dueSoonRemindedFor", "is distinct from", (eb) => eb.ref("dueOn"))
      .where(
        sql<boolean>`(coalesce(due_on_moved_at, asked_at) at time zone 'Europe/London')::date <= due_on - ${dueSoonWithin}::int`,
      )
      .where((eb) => eb.not(isAnswered("counterparty")(eb)));
  return each(await due(db).execute(), (id) =>
    db.transaction().execute(async (trx) => {
      await lockFileRequest(trx, id);
      if (!(await due(trx).where("id", "=", id).executeTakeFirst())) {
        return false;
      }
      await trx
        .updateTable("fileRequests")
        .set((eb) => ({ dueSoonRemindedFor: eb.ref("dueOn") }))
        .where("id", "=", id)
        .execute();
      await announceFileRequestReminder(trx, id, "dueSoon");
      return true;
    }),
  );
}

/**
 * Reminds the Operations team, and the Counterparty if nothing has answered
 * it, of each File request still Open after its due date: how many it was.
 */
export async function remindOfOverdueRequests(
  db: Kysely<DB>,
  now: Date,
): Promise<number> {
  const today = ukDateOf(now);
  const due = (from: Kysely<DB>) =>
    from
      .selectFrom("fileRequests")
      .select((eb) => ["id", isAnswered("counterparty")(eb).as("answered")])
      .where(overdue(now))
      // It's a day late when it's overdue.
      .where("dueOn", ">=", daysAfter(today, -1 - lateBy))
      .where("overdueRemindedFor", "is distinct from", (eb) => eb.ref("dueOn"));
  return each(await due(db).execute(), (id) =>
    db.transaction().execute(async (trx) => {
      await lockFileRequest(trx, id);
      const request = await due(trx).where("id", "=", id).executeTakeFirst();
      if (!request) return false;
      await trx
        .updateTable("fileRequests")
        .set((eb) => ({ overdueRemindedFor: eb.ref("dueOn") }))
        .where("id", "=", id)
        .execute();
      await announceFileRequestReminder(trx, id, {
        overdue: { answered: Boolean(request.answered) },
      });
      return true;
    }),
  );
}

/**
 * Reminds the receiving side and the sender of each Available Transfer within
 * 7 days of its last, in UK time, that nobody has Collected, unless it's
 * Reported: how many it was.
 */
export async function remindOfExpiring(
  db: Kysely<DB>,
  now: Date,
): Promise<number> {
  const today = ukDateOf(now);
  const due = (from: Kysely<DB>) =>
    from
      .selectFrom("transfers")
      .select(["transfers.id", "transfers.sentBy"])
      .where("transfers.status", "=", "available")
      .where("transfers.expiresOn", ">=", today)
      .where("transfers.expiresOn", "<=", daysAfter(today, expiringWithin))
      .where("transfers.expiryRemindedAt", "is", null)
      .where((eb) => eb.not(eb.or([collected(eb), reported(eb)])));
  return each(await due(db).execute(), (id) =>
    db.transaction().execute(async (trx) => {
      await lockTransfer(trx, id);
      const transfer = await due(trx)
        .where("transfers.id", "=", id)
        .executeTakeFirst();
      if (!transfer) return false;
      await trx
        .updateTable("transfers")
        .set({ expiryRemindedAt: now })
        .where("id", "=", id)
        .execute();
      await announceExpiring(trx, transfer);
      return true;
    }),
  );
}

/**
 * Reminds the sending side and Administrators of each Transfer Reported 24
 * hours ago that nobody has answered: how many it was.
 */
export async function remindOfReports(
  db: Kysely<DB>,
  now: Date,
): Promise<number> {
  const since = now.getTime() - reportWait;
  const due = (from: Kysely<DB>) =>
    from
      .selectFrom("transfers")
      .select("transfers.id")
      .where(reported)
      .where("transfers.reportedAt", "<=", new Date(since))
      .where("transfers.reportedAt", ">", new Date(since - lateBy * day))
      .where(({ exists, selectFrom }) =>
        exists(
          selectFrom("transferReports")
            .select("transferReports.id")
            .whereRef("transferReports.transferId", "=", "transfers.id")
            .where("transferReports.answer", "is", null)
            .where("transferReports.remindedAt", "is", null),
        ),
      );
  return each(await due(db).execute(), (id) =>
    db.transaction().execute(async (trx) => {
      await lockTransfer(trx, id);
      if (!(await due(trx).where("transfers.id", "=", id).executeTakeFirst())) {
        return false;
      }
      await trx
        .updateTable("transferReports")
        .set({ remindedAt: now })
        .where("transferId", "=", id)
        .where("answer", "is", null)
        .execute();
      await announceReportUnanswered(trx, id);
      return true;
    }),
  );
}

/** Whether nothing has been heard of their copies, from them or for them. */
const isSilent = (holder: CopyHolder) => !isDone(holder) && !holder.answer;

/**
 * Reminds each person asked 2 days ago to delete their copies of a
 * Misdelivery who has said nothing of them since, and whose copies nobody has
 * settled. Someone who has left that side by then isn't, as they can't open
 * Files to answer, so FGA is asked first, and one it can't answer for waits
 * for the next run. 2 days are up at the same time in the UK, 2 days on:
 * how many Misdeliveries it was.
 */
export async function remindOfCopiesLeft(
  db: Kysely<DB>,
  lister: UserLister,
  now: Date,
): Promise<number> {
  const due = (from: Kysely<DB>) =>
    from
      .selectFrom("transfers")
      .select("transfers.id")
      .where("transfers.id", "in", copiesLeft(from))
      .where(
        sql<boolean>`(transfers.misdelivery_at at time zone 'Europe/London' + ${copiesWait} * interval '1 day') at time zone 'Europe/London' <= ${now}`,
      )
      .where(
        "transfers.misdeliveryAt",
        ">",
        new Date(now.getTime() - (copiesWait + lateBy) * day),
      )
      .where("transfers.copiesRemindedAt", "is", null);
  /** Who has said nothing of theirs. */
  const silent = async (from: Kysely<DB>, id: string) =>
    (await copyHolders(from, [id])).get(id)!.filter(isSilent);
  const remind = async (id: string) => {
    const sides = (await sidesOf(db, id))!;
    // Asked before the row is locked, as FGA may take a while.
    const [asked] = await reachable(db, lister, [
      { sides, holders: await silent(db, id) },
    ]);
    const there = new Set(
      asked!.flatMap(({ person, contact }) => (contact ? [] : [person.id])),
    );
    return db.transaction().execute(async (trx) => {
      await lockTransfer(trx, id);
      await checkTeam(trx, "transfers", id, sides.teamId);
      if (!(await due(trx).where("transfers.id", "=", id).executeTakeFirst())) {
        return false;
      }
      await trx
        .updateTable("transfers")
        .set({ copiesRemindedAt: now })
        .where("id", "=", id)
        .execute();
      const people = (await silent(trx, id))
        .map(({ person }) => person)
        .filter(({ id }) => there.has(id));
      await announceCopiesUnanswered(trx, id, people);
      return people.length > 0;
    });
  };
  return each(await due(db).execute(), (id) => asTeamsMove(() => remind(id)));
}
