// What needs doing by our staff. A team's work is its members' alone, so an
// Administrator who's in none has only what they alone can do.
import type { Asker } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { MistakeAsk } from "../lib/to-do.ts";
import { daysAfter, ukDateOf } from "../lib/file-kinds.ts";
import { expiringWithin, type ToDoGroup } from "../lib/to-do.ts";
import { copiesLeft, copyHolders, isDone } from "./deleting-copies.server.ts";
import {
  type Entry,
  type EntryPage,
  memberTeams,
  pageOfEntries,
  seenTeams,
  shows,
  type Teams,
} from "./entries.server.ts";

/** A possible mistake, and what the User has to do about it. */
export interface Mistake extends Entry {
  asks: MistakeAsk;
  /** When it was Reported, or became a Misdelivery. */
  since: Date;
  /** How many have neither confirmed they deleted their copies nor been settled. */
  left: number;
  /** How many of those have said that they can't. */
  cannotConfirm: number;
}

export type ToDo = Record<Exclude<ToDoGroup, "mistakes">, EntryPage> & {
  mistakes: Omit<EntryPage, "entries"> & { entries: Mistake[] };
};

const nothing = { entries: [], found: 0, page: 1, pages: 1 };

/**
 * What's Reported and waits for our side's answer, and each Misdelivery that
 * someone still has to delete copies of: every team's for an Administrator.
 * A member of its receiving side has only one they downloaded themselves.
 */
async function mistakesOf(
  db: Kysely<DB>,
  teams: Teams,
  userId: string,
  page: number,
): Promise<ToDo["mistakes"]> {
  const listed = await pageOfEntries(
    db,
    teams,
    (eb) =>
      eb.or([
        eb.and([eb("type", "=", "sent"), shows("reported")]),
        eb.and([
          eb("id", "in", copiesLeft(db)),
          teams === "all" ? eb.lit(true) : eb("type", "=", "sent"),
        ]),
        eb.and([
          eb("type", "=", "received"),
          eb("id", "in", copiesLeft(db, userId)),
        ]),
      ]),
    { page, order: "oldest" },
  );
  const ids = listed.entries.map(({ id }) => id);
  if (ids.length === 0) return { ...listed, entries: [] };
  const holders = await copyHolders(db, ids);
  const kept = await db
    .selectFrom("transfers")
    .select(["id", "reportedAt", "misdeliveryAt"])
    .where("id", "in", ids)
    .execute();
  return {
    ...listed,
    entries: listed.entries.map((entry) => {
      const { reportedAt, misdeliveryAt } = kept.find(
        ({ id }) => id === entry.id,
      )!;
      const left = holders.get(entry.id)!.filter((holder) => !isDone(holder));
      const theirs = left.some(({ person }) => person.id === userId);
      return {
        ...entry,
        asks: !misdeliveryAt
          ? "answer"
          : entry.type === "received" && theirs
            ? "delete"
            : "copies",
        since: misdeliveryAt ?? reportedAt!,
        left: left.length,
        cannotConfirm: left.filter(({ answer }) => answer).length,
      };
    }),
  };
}

/**
 * How many Misdeliveries to `asker`'s User's own teams they downloaded, and
 * haven't confirmed they deleted: each is among their possible mistakes too.
 */
export async function countStaffCopies(
  db: Kysely<DB>,
  asker: Asker,
  userId: string,
): Promise<number> {
  const { found } = await pageOfEntries(
    db,
    await memberTeams(db, asker),
    (eb) =>
      eb.and([
        eb("type", "=", "received"),
        eb("id", "in", copiesLeft(db, userId)),
      ]),
    { page: 1 },
  );
  return found;
}

/** What needs doing by `asker`'s User, each group at the page asked for. */
export async function readToDo(
  db: Kysely<DB>,
  asker: Asker,
  userId: string,
  pages: Partial<Record<ToDoGroup, number>>,
): Promise<ToDo> {
  const administrator = (await seenTeams(db, asker)) === "all";
  const mine = await memberTeams(db, asker);
  const today = ukDateOf(new Date());
  const asked = (group: ToDoGroup) => pages[group] ?? 1;
  return {
    mistakes: await mistakesOf(
      db,
      administrator ? "all" : mine,
      userId,
      asked("mistakes"),
    ),
    // Nobody can be given one that has ended.
    needTeam: administrator
      ? await pageOfEntries(
          db,
          "all",
          (eb) => eb.and([shows("needs_team"), shows("checking", "available")]),
          { page: asked("needTeam"), order: "oldest" },
        )
      : nothing,
    newFiles: await pageOfEntries(
      db,
      mine,
      (eb) =>
        eb.and([
          eb("type", "=", "received"),
          shows("available"),
          eb("lastDay", ">=", today),
        ]),
      { page: asked("newFiles"), order: "oldest" },
    ),
    fileRequests: await pageOfEntries(
      db,
      mine,
      () => shows("answered", "overdue"),
      { page: asked("fileRequests"), order: "soonest" },
    ),
    expiring: await pageOfEntries(
      db,
      mine,
      (eb) =>
        eb.and([
          eb("type", "=", "sent"),
          shows("available"),
          eb("lastDay", ">=", today),
          eb("lastDay", "<=", daysAfter(today, expiringWithin)),
        ]),
      { page: asked("expiring"), order: "soonest" },
    ),
  };
}
