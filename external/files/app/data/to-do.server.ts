// What needs doing by our staff. A team's work is its members' alone, so an
// Administrator who's in none has only what they alone can do.
import type { Asker } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { daysAfter, ukDateOf } from "../lib/file-kinds.ts";
import { expiringWithin, type ToDoGroup } from "../lib/to-do.ts";
import {
  type EntryPage,
  memberTeams,
  pageOfEntries,
  seenTeams,
  shows,
} from "./entries.server.ts";

export type ToDo = Record<ToDoGroup, EntryPage>;

const nothing: EntryPage = { entries: [], found: 0, page: 1, pages: 1 };

/** What needs doing by `asker`'s User, each group at the page asked for. */
export async function readToDo(
  db: Kysely<DB>,
  asker: Asker,
  pages: Partial<Record<ToDoGroup, number>>,
): Promise<ToDo> {
  const administrator = (await seenTeams(db, asker)) === "all";
  const mine = await memberTeams(db, asker);
  const today = ukDateOf(new Date());
  const asked = (group: ToDoGroup) => pages[group] ?? 1;
  return {
    // What's Reported and waits for our side's answer, and each Misdelivery
    // with copies to settle, once Files keeps them (ADR 0115): an
    // Administrator's are every team's.
    mistakes: nothing,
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
