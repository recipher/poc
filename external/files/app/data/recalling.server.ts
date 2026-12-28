// Taking a Transfer back (ADRs 0111, 0115): anyone on its sending side may,
// and an Administrator when that side is ours.
import type { Author, Result } from "@poc/db";
import { type Asker, platform, type UserLister } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { receivingSide } from "../lib/downloads.ts";
import {
  isRecallable,
  type RecallRefusal,
  type RecallRequest,
} from "../lib/recalling.ts";
import type { Checks } from "./checks.server.ts";
import { deleteEndedFiles } from "./deleting-files.server.ts";
import { isOnSide } from "./download-access.server.ts";
import {
  sidesOf,
  transferOpeners,
  type TransferSides,
} from "./openers.server.ts";
import type { StoredFiles } from "./stored-files.server.ts";
import { lockTransfer, recall } from "./transfer-status.server.ts";

/**
 * How long after a recall its files are looked for again, in milliseconds,
 * in case deleting them failed: long enough for the recall to have committed.
 */
const deletingAgain = 60 * 1000;

/** Whether `asker`'s User may recall what `side` sent between `sides`, now. */
function mayRecall(
  asker: Asker,
  sides: TransferSides,
  side: RecallRequest["side"],
): Promise<boolean> {
  const live = { mutation: true };
  if (side === "counterparty") return isOnSide(asker, sides, side, live);
  // One whose Legal Entity has no team now is an Administrator's alone.
  return sides.teamId === null
    ? asker.check(platform, "administrator", live)
    : asker.check(`operations_team:${sides.teamId}`, "can_recall_files", live);
}

/**
 * Recalls the Transfer `id` as `author`: from then on nobody downloads it,
 * and its message and files are gone. Should deleting the files fail it's
 * still Recalled, and the check it asked for deletes them later.
 */
export async function recallTransfer(
  {
    db,
    author,
    asker,
    lister,
    stored,
    checks,
  }: {
    db: Kysely<DB>;
    author: Author;
    asker: Asker;
    lister: UserLister;
    stored: Pick<StoredFiles, "delete">;
    checks: Checks;
  },
  id: string,
  { side, reason, note }: RecallRequest,
): Promise<Result<undefined, RecallRefusal>> {
  const sides = await sidesOf(db, id);
  if (
    !sides ||
    receivingSide(sides.direction) === side ||
    !(await mayRecall(asker, sides, side))
  ) {
    return { ok: false, failure: "notPermitted" };
  }
  // Asked before the row is locked, as FGA may take a while.
  const openers = await transferOpeners(db, lister, sides);
  const recalled = await db.transaction().execute(async (trx) => {
    const locked = await lockTransfer(trx, id);
    if (!locked || !isRecallable(locked.row.status)) return false;
    await recall(trx, author, locked, { reason, note: note || null }, openers);
    // Asked for before it's kept, so that a server that stops here still
    // has its files deleted. Not being able to ask never stops a recall:
    // that no more is disclosed matters most.
    try {
      await checks.schedule(id, deletingAgain);
    } catch (error) {
      console.error(
        `Couldn't ask for the files of recalled Transfer ${id} to be checked for`,
        error,
      );
    }
    return true;
  });
  if (!recalled) return { ok: false, failure: "finished" };
  try {
    await deleteEndedFiles(db, stored, id);
  } catch (error) {
    console.error(
      `Couldn't delete the files of recalled Transfer ${id} yet`,
      error,
    );
  }
  return { ok: true, value: undefined };
}
