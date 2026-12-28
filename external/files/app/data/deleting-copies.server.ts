// The copies people downloaded of a Misdelivery (ADR 0115): who has any, by
// the Downloads of its receiving side, and what each has said of theirs.
// Someone is known by their Auth0 id, which an Email change leaves alone, and
// is named as they were at the time.
import { type Author, newId, type Result } from "@poc/db";
import type { Asker } from "@poc/fga";
import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import { receivingSide } from "../lib/downloads.ts";
import type { MistakeRefusal } from "../lib/mistakes.ts";
import type { TransferSide } from "../lib/transfers.ts";
import { isOnSide } from "./download-access.server.ts";
import {
  announceTransfer,
  announceTransferUpdated,
} from "./files-events.server.ts";
import { sidesOf } from "./openers.server.ts";
import { lockTransfer } from "./transfer-status.server.ts";

/** What someone has said of their copies. */
export interface CopiesAnswer {
  /** Whether they deleted them and passed none on, or can't confirm it. */
  confirmed: boolean;
  at: Date;
  /** Why they can't: for them and Administrators alone. */
  note: string | null;
}

/** Someone who downloaded a Misdelivery, as they were at their last Download. */
export interface CopyHolder {
  person: Author;
  /** `null` until they've answered. */
  answer: CopiesAnswer | null;
}

/** The side a `transfers` row is to: `receivingSide`, for a query. */
const receiver = sql<TransferSide>`case transfers.direction
  when 'out' then ${receivingSide("out")} else ${receivingSide("in")} end`;

/** Every Download by the receiving side of a Transfer, with its Transfer. */
const received = (db: Kysely<DB>) =>
  db
    .selectFrom("downloads")
    .innerJoin("transferFiles", "transferFiles.id", "downloads.fileId")
    .innerJoin("transfers", "transfers.id", "transferFiles.transferId")
    .where("downloads.side", "=", receiver);

/**
 * The ids of the Misdeliveries that someone, or `userId` alone, still has to
 * confirm they deleted their copies of: the one place that says who's done.
 */
export const copiesLeft = (db: Kysely<DB>, userId?: string) =>
  received(db)
    .select("transfers.id")
    .where("transfers.misdeliveryAt", "is not", null)
    .$if(userId !== undefined, (q) => q.where("downloads.userId", "=", userId!))
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("transferCopyAnswers")
            .select("transferCopyAnswers.id")
            .whereRef("transferCopyAnswers.transferId", "=", "transfers.id")
            .whereRef("transferCopyAnswers.userId", "=", "downloads.userId")
            .where("confirmed", "=", true),
        ),
      ),
    );

/**
 * Everyone who downloaded each of the Transfers `ids` on its receiving side,
 * by name, with what they've said since, by the Transfer's id. A Transfer
 * nobody there downloaded has none.
 */
export async function copyHolders(
  db: Kysely<DB>,
  ids: readonly string[],
): Promise<Map<string, CopyHolder[]>> {
  const holders = new Map<string, CopyHolder[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return holders;
  const people = await received(db)
    .select([
      "transfers.id as transferId",
      "downloads.userId as id",
      "downloads.userName as name",
      "downloads.userEmail as email",
    ])
    .distinctOn(["transfers.id", "downloads.userId"])
    .where("transfers.id", "in", ids)
    .orderBy("transfers.id")
    .orderBy("downloads.userId")
    .orderBy("downloads.at", "desc")
    .execute();
  // Whether they've confirmed, or else the last they said.
  const answers = await db
    .selectFrom("transferCopyAnswers")
    .select(["transferId", "userId", "confirmed", "at", "note"])
    .distinctOn(["transferId", "userId"])
    .where("transferId", "in", ids)
    .orderBy("transferId")
    .orderBy("userId")
    .orderBy("confirmed", "desc")
    .orderBy("at", "desc")
    .execute();
  for (const { transferId, ...person } of people.sort((a, b) =>
    a.name.localeCompare(b.name, "en-GB"),
  )) {
    const said = answers.find(
      (each) => each.transferId === transferId && each.userId === person.id,
    );
    holders.get(transferId)!.push({
      person,
      answer: said
        ? { confirmed: said.confirmed, at: said.at, note: said.note }
        : null,
    });
  }
  return holders;
}

/**
 * Keeps what `author` says of the copies they downloaded of the Misdelivery
 * `id`, as one of `side`, which they must still be on. Someone who can't
 * confirm may still do so later, and both are kept.
 */
export async function answerOfCopies(
  { db, author, asker }: { db: Kysely<DB>; author: Author; asker: Asker },
  id: string,
  {
    side,
    ...said
  }: { side: TransferSide; confirmed: boolean; note: string | null },
): Promise<Result<undefined, MistakeRefusal>> {
  const refuse = (failure: MistakeRefusal) => ({ ok: false, failure }) as const;
  const sides = await sidesOf(db, id);
  if (
    !sides ||
    receivingSide(sides.direction) !== side ||
    !(await isOnSide(asker, sides, side, { mutation: true }))
  ) {
    return refuse("notPermitted");
  }
  return db.transaction().execute(async (trx) => {
    // Held so that two answers at once are kept one after the other.
    const locked = await lockTransfer(trx, id);
    const holder = (await copyHolders(trx, [id]))
      .get(id)!
      .find(({ person }) => person.id === author.id);
    if (!locked?.row.misdeliveryAt || !holder) return refuse("notPermitted");
    if (holder.answer?.confirmed) return refuse("alreadyConfirmed");
    await trx
      .insertInto("transferCopyAnswers")
      .values({
        id: newId(),
        transferId: id,
        at: new Date(),
        userId: author.id,
        userName: author.name,
        userEmail: author.email,
        ...said,
      })
      .execute();
    await (said.confirmed
      ? announceTransferUpdated(trx, author, locked.row)
      : announceTransfer(trx, author, id, "copiesNotConfirmed"));
    return { ok: true, value: undefined } as const;
  });
}
