// Saying that a Transfer was a mistake (ADR 0115): "This isn't for us", by
// anyone on its receiving side, and the answer, by whoever may recall it.
import type { Author, Result } from "@poc/db";
import type { Asker, UserLister } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { receivingSide } from "../lib/downloads.ts";
import {
  isReportable,
  type MistakeReason,
  type MistakeRefusal,
  type MistakeRequest,
} from "../lib/mistakes.ts";
import { isRecallable } from "../lib/recalling.ts";
import type { TransferSide } from "../lib/transfers.ts";
import type { Checks } from "./checks.server.ts";
import { answerOfCopies, settleCopies } from "./deleting-copies.server.ts";
import { isOnSide } from "./download-access.server.ts";
import {
  sidesOf,
  transferOpeners,
  type TransferSides,
} from "./openers.server.ts";
import { mayRecall, recallTransfer } from "./recalling.server.ts";
import type { StoredFiles } from "./stored-files.server.ts";
import {
  lockTransfer,
  markMisdelivery,
  report,
  sayRight,
} from "./transfer-status.server.ts";
import { isReported, isSeenBy } from "./visibility.server.ts";

/** Who says so, what asks FGA about them, and what a recall needs. */
interface Mistaken {
  db: Kysely<DB>;
  author: Author;
  asker: Asker;
  lister: UserLister;
  stored: Pick<StoredFiles, "delete">;
  checks: Checks;
}

type Said = Result<undefined, MistakeRefusal>;

const done = { ok: true, value: undefined } as const;
const refuse = (failure: MistakeRefusal) => ({ ok: false, failure }) as const;

/**
 * Keeps that `author`, on `side`, says the Transfer `id` isn't for them,
 * which stops that side's downloads until it's answered. It needs FGA, as it
 * keeps who could open it until now.
 */
async function reportTransfer(
  { db, author, asker, lister }: Mistaken,
  id: string,
  { side, note }: { side: TransferSide; note: string },
): Promise<Said> {
  const sides = await sidesOf(db, id);
  if (
    !sides ||
    receivingSide(sides.direction) !== side ||
    !(await isOnSide(asker, sides, side, { mutation: true }))
  ) {
    return refuse("notPermitted");
  }
  // Asked before the row is locked, as FGA may take a while.
  const openers = await transferOpeners(db, lister, sides);
  return db.transaction().execute(async (trx) => {
    const locked = await lockTransfer(trx, id);
    // One they may not know of is as good as none.
    if (!locked || !isSeenBy(locked.row, side)) return refuse("notPermitted");
    const { status, misdeliveryAt } = locked.row;
    if (isReported(locked.row)) return refuse("alreadyReported");
    if (!isReportable(status) || misdeliveryAt) return refuse("finished");
    await report(trx, author, locked, note || null, openers);
    return done;
  });
}

/** The two sides of the Transfer `id`, if the User may answer as `side`. */
async function answering(
  { db, asker }: Mistaken,
  id: string,
  side: TransferSide,
): Promise<TransferSides | undefined> {
  const sides = await sidesOf(db, id);
  return sides &&
    receivingSide(sides.direction) !== side &&
    (await mayRecall(asker, sides, side))
    ? sides
    : undefined;
}

/**
 * Answers that the Reported Transfer `id` was right, which opens it again,
 * for as long as it had left.
 */
async function answerRight(
  by: Mistaken,
  id: string,
  { side, note }: { side: TransferSide; note: string },
): Promise<Said> {
  if (!(await answering(by, id, side))) return refuse("notPermitted");
  return by.db.transaction().execute(async (trx) => {
    const locked = await lockTransfer(trx, id);
    if (!locked || !isReported(locked.row)) return refuse("notReported");
    await sayRight(trx, by.author, locked, note || null);
    return done;
  });
}

/**
 * Says that the Transfer `id` was a mistake, whether or not it's Reported:
 * recalls one that can still be, and marks one that has ended a Misdelivery,
 * if it ever became Available.
 */
async function sayMistaken(
  by: Mistaken,
  id: string,
  {
    side,
    reason,
    note,
  }: { side: TransferSide; reason: MistakeReason; note: string },
): Promise<Said> {
  const { db, author, lister } = by;
  const sides = await answering(by, id, side);
  if (!sides) return refuse("notPermitted");
  // Tried first, as one may end meanwhile and never comes back.
  const recalled = await recallTransfer(by, id, { side, reason, note });
  if (recalled.ok) return done;
  if (recalled.failure !== "finished") return refuse("notPermitted");
  const openers = await transferOpeners(db, lister, sides);
  return db.transaction().execute(async (trx) => {
    const locked = await lockTransfer(trx, id);
    const { status, availableAt, misdeliveryAt } = locked!.row;
    if (misdeliveryAt) return refuse("alreadyMistake");
    if (isRecallable(status) || !availableAt) return refuse("finished");
    await markMisdelivery(
      trx,
      author,
      locked!,
      { reason, note: note || null },
      openers,
    );
    return done;
  });
}

/** Does what `request` says about the Transfer `id`, or answers why not. */
export function sayOf(
  by: Mistaken,
  id: string,
  request: MistakeRequest,
): Promise<Said> {
  // By an Administrator as themselves, on neither side.
  if (request.act === "settle") return settleCopies(by, id, request);
  const { side } = request;
  switch (request.act) {
    case "report":
      return reportTransfer(by, id, request);
    case "right":
      return answerRight(by, id, request);
    case "mistake":
      return sayMistaken(by, id, request);
    case "deleted":
      return answerOfCopies(by, id, { side, confirmed: true, note: null });
    case "cannotConfirm":
      return answerOfCopies(by, id, {
        side,
        confirmed: false,
        note: request.note,
      });
  }
}
