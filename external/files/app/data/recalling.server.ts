// Taking a Transfer back (ADRs 0111, 0115): anyone on its sending side may,
// and an Administrator when that side is ours.
import type { Result } from "@poc/db";
import type { Asker } from "@poc/fga";

import { receivingSide } from "../lib/downloads.ts";
import {
  isRecallable,
  type RecallRefusal,
  type RecallRequest,
} from "../lib/recalling.ts";
import { isMistake } from "../lib/mistakes.ts";
import { isAdministrator } from "./administrator.server.ts";
import {
  askForFilesLeft,
  deleteEndedFilesNow,
} from "./deleting-files.server.ts";
import { isOnSide } from "./download-access.server.ts";
import {
  sidesOf,
  transferOpeners,
  type TransferSides,
} from "./openers.server.ts";
import { isReported } from "./visibility.server.ts";
import type { Sender } from "./recipient.server.ts";
import type { StoredFiles } from "./stored-files.server.ts";
import { asTeamsMove, checkTeam } from "./team-now.server.ts";
import { lockTransfer, recall } from "./transfer-status.server.ts";

/** Who takes something back, what's asked of FGA, and what deleting needs. */
export interface Withdrawing extends Omit<Sender, "storage"> {
  stored: Pick<StoredFiles, "delete">;
}

/**
 * Whether `asker`'s User may recall what `side` sent between `sides`, now,
 * and so say whether it was a mistake.
 */
export function mayRecall(
  asker: Asker,
  sides: TransferSides,
  side: RecallRequest["side"],
): Promise<boolean> {
  const live = { mutation: true };
  if (side === "counterparty") return isOnSide(asker, sides, side, live);
  // One whose Legal Entity has no team now is an Administrator's alone.
  return sides.teamId === null
    ? isAdministrator(asker, live)
    : asker.check(`operations_team:${sides.teamId}`, "can_recall_files", live);
}

/**
 * Recalls the Transfer `id` as `author`: from then on nobody downloads it,
 * and its message and files are gone. For a reason that's a mistake it's a
 * Misdelivery too, if it ever became Available, which answers whoever
 * Reported it. Should deleting the files fail it's
 * still Recalled, and the check it asked for deletes them later.
 */
export const recallTransfer = (
  by: Withdrawing,
  id: string,
  request: RecallRequest,
): Promise<Result<undefined, RecallRefusal>> =>
  asTeamsMove(() => withdraw(by, id, request));

async function withdraw(
  { db, author, asker, lister, stored, checks }: Withdrawing,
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
  const failure = await db.transaction().execute(async (trx) => {
    const locked = await lockTransfer(trx, id);
    await checkTeam(trx, "transfers", id, sides.teamId);
    if (!locked || !isRecallable(locked.row.status)) return "finished";
    // Its receiving side is waiting to hear whether it was a mistake.
    if (isReported(locked.row) && !isMistake(reason)) return "reported";
    await recall(trx, author, locked, { reason, note: note || null }, openers);
    await askForFilesLeft(checks, id);
    return undefined;
  });
  if (failure) return { ok: false, failure };
  await deleteEndedFilesNow(db, stored, id);
  return { ok: true, value: undefined };
}
