// The copies people downloaded of a Misdelivery (ADR 0115): who has any, by
// the Downloads of its receiving side, and what each has said of theirs.
// Someone is known by their Auth0 id, which an Email change leaves alone, and
// is named as they were at the time.
import { type Author, newId, type Result } from "@poc/db";
import { toEmailKey } from "@poc/events";
import { type Asker, platform, type UserLister } from "@poc/fga";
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
import { sidesOf, type TransferSides } from "./openers.server.ts";
import { lockTransfer } from "./transfer-status.server.ts";

/** What someone has said of their copies. */
export interface CopiesAnswer {
  /** Whether they deleted them and passed none on, or can't confirm it. */
  confirmed: boolean;
  at: Date;
  /** Why they can't: for them and Administrators alone. */
  note: string | null;
}

/** That an Administrator settled someone's copies outside Files. */
export interface CopiesSettled {
  at: Date;
  by: Author;
  /** How: for Administrators alone. `null` once it's Erased. */
  note: string | null;
}

/** Someone who downloaded a Misdelivery, as they were at their last Download. */
export interface CopyHolder {
  person: Author;
  /** `null` until they've answered. */
  answer: CopiesAnswer | null;
  /** `null` unless an Administrator has. */
  settled: CopiesSettled | null;
}

/** Whether nothing more is wanted of them: `copiesLeft`, for one of them. */
export const isDone = ({ answer, settled }: CopyHolder): boolean =>
  settled !== null || answer?.confirmed === true;

/** Whether their own page still speaks of it: not once it's settled for them. */
export const isAsked = ({ answer, settled }: CopyHolder): boolean =>
  settled === null || answer?.confirmed === true;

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
 * confirm they deleted their copies of, or have settled: with `isDone`, the
 * one place that says who's done, so change the two together.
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
    )
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("transferCopySettlements")
            .select("transferCopySettlements.id")
            .whereRef("transferCopySettlements.transferId", "=", "transfers.id")
            .whereRef(
              "transferCopySettlements.userId",
              "=",
              "downloads.userId",
            ),
        ),
      ),
    );

/**
 * Everyone who downloaded each of the Transfers `ids` on its receiving side,
 * by name, with what they've said since and whether it was settled, by the
 * Transfer's id. A Transfer nobody there downloaded has none.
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
  const settlements = await db
    .selectFrom("transferCopySettlements")
    .select(["transferId", "userId", "at", "settledBy", "note"])
    .where("transferId", "in", ids)
    .execute();
  for (const { transferId, ...person } of people.sort((a, b) =>
    a.name.localeCompare(b.name, "en-GB"),
  )) {
    const isTheirs = (each: { transferId: string; userId: string }) =>
      each.transferId === transferId && each.userId === person.id;
    const said = answers.find(isTheirs);
    const settled = settlements.find(isTheirs);
    holders.get(transferId)!.push({
      person,
      answer: said
        ? { confirmed: said.confirmed, at: said.at, note: said.note }
        : null,
      settled: settled
        ? { at: settled.at, by: settled.settledBy, note: settled.note }
        : null,
    });
  }
  return holders;
}

/** Someone who has copies, and where to reach them if Files no longer can. */
export interface ReachableHolder extends CopyHolder {
  /**
   * Their email now, once they've left the side, so that they can only be
   * reached outside Files, or `null` while they can answer or are done.
   */
  contact: string | null;
}

/** A Misdelivery's two sides, and who has copies of it. */
export interface HeldCopies {
  sides: TransferSides;
  holders: readonly CopyHolder[];
}

/**
 * The people of each of `held`, in its order, saying who of those still
 * waited for is no longer on the side it was to, as FGA says now: they can't
 * answer in Files. FGA knows them by the email they have now, so an Email
 * change alone doesn't lose anyone. Throws `FgaUnavailable` when it doesn't
 * answer.
 */
export async function reachable(
  db: Kysely<DB>,
  lister: UserLister,
  held: readonly HeldCopies[],
): Promise<ReachableHolder[][]> {
  const waiting = held.flatMap(({ holders }) =>
    holders.filter((holder) => !isDone(holder)).map(({ person }) => person.id),
  );
  const now = new Map(
    waiting.length === 0
      ? []
      : (
          await db
            .selectFrom("people")
            .select(["id", "email"])
            .where("id", "in", waiting)
            .execute()
        ).map(({ id, email }) => [id, email]),
  );
  // Each side is asked about once, however many of its people are waited for.
  const asked = new Map<string, Promise<Set<string>>>();
  const peopleOf = (side: string) => {
    const people =
      asked.get(side) ??
      lister
        .usersOf(side, "can_exchange_files")
        .then((emails) => new Set(emails.map(toEmailKey)));
    asked.set(side, people);
    return people;
  };
  return Promise.all(
    held.map(async ({ sides, holders }) => {
      if (holders.every(isDone)) {
        return holders.map((holder) => ({ ...holder, contact: null }));
      }
      const side = receivingObject(sides);
      const there = side ? await peopleOf(side) : new Set<string>();
      return holders.map((holder) => {
        const email = now.get(holder.person.id) ?? holder.person.email;
        return {
          ...holder,
          contact:
            isDone(holder) || there.has(toEmailKey(email)) ? null : email,
        };
      });
    }),
  );
}

/** The side a Transfer is to, as FGA knows it: none when it has no team. */
const receivingObject = ({ direction, teamId, counterparty }: TransferSides) =>
  receivingSide(direction) === "counterparty"
    ? `${counterparty.type}:${counterparty.id}`
    : teamId && `operations_team:${teamId}`;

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

/**
 * Keeps that `author`, an Administrator, has settled `personId`'s copies of
 * the Misdelivery `id` outside Files, and how, so that nobody waits for them
 * any more. They may still confirm it themselves.
 */
export async function settleCopies(
  { db, author, asker }: { db: Kysely<DB>; author: Author; asker: Asker },
  id: string,
  { personId, note }: { personId: string; note: string },
): Promise<Result<undefined, MistakeRefusal>> {
  const refuse = (failure: MistakeRefusal) => ({ ok: false, failure }) as const;
  if (!(await asker.check(platform, "administrator", { mutation: true }))) {
    return refuse("notPermitted");
  }
  return db.transaction().execute(async (trx) => {
    // Held so that it's wholly before or after they confirm, or an Erase.
    const locked = await lockTransfer(trx, id);
    const holder = (await copyHolders(trx, [id]))
      .get(id)!
      .find(({ person }) => person.id === personId);
    if (!locked?.row.misdeliveryAt || !holder) return refuse("notPermitted");
    if (isDone(holder)) return refuse("alreadySettled");
    await trx
      .insertInto("transferCopySettlements")
      .values({
        id: newId(),
        transferId: id,
        at: new Date(),
        userId: holder.person.id,
        userName: holder.person.name,
        userEmail: holder.person.email,
        settledBy: author,
        note,
      })
      .execute();
    await announceTransferUpdated(trx, author, locked.row);
    return { ok: true, value: undefined } as const;
  });
}
