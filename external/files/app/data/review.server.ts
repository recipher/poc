// What our staff look at before every send (ADR 0115): who could open it,
// and what suggests a mistake.
import type { Result } from "@poc/db";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { Recipient, ReviewRequest, SendRefusal } from "../lib/sending.ts";
import type { CounterpartyRef } from "../lib/transfers.ts";
import { workersOf } from "./connected.server.ts";
import { type Opener, whoCanOpen } from "./openers.server.ts";
import { recipientRefusal, type Sender } from "./recipient.server.ts";

export interface Review {
  openers: Opener[];
  /** Whether our side has never sent this Counterparty anything. */
  firstSend: boolean;
  /**
   * Each file for a Worker whose name holds the full name of another in the
   * same Legal Entity.
   */
  named: NamedFile[];
}

export interface NamedFile {
  file: string;
  worker: string;
}

/** What to look at before sending files of these names to `recipient`. */
export async function reviewTransfer(
  sender: Sender,
  { fileNames, ...recipient }: ReviewRequest,
): Promise<Result<Review, SendRefusal>> {
  const failure = await recipientRefusal(sender, recipient);
  if (failure) return { ok: false, failure };
  const { db, lister } = sender;
  return {
    ok: true,
    value: {
      openers: await whoCanOpen(db, lister, recipient.counterparty),
      firstSend: await isFirstSend(db, recipient.counterparty),
      named: await filesNamingOthers(db, recipient, fileNames),
    },
  };
}

/**
 * Whether no Transfer of ours to `counterparty` has reached them, or is
 * about to. One Refused, Recalled or Erased doesn't count, nor a Misdelivery:
 * a mistake taken back mustn't silence the warning the next time.
 */
async function isFirstSend(
  db: Kysely<DB>,
  { type, id }: CounterpartyRef,
): Promise<boolean> {
  const before = await db
    .selectFrom("transfers")
    .select("id")
    .where("direction", "=", "out")
    .where("counterpartyType", "=", type)
    .where("counterpartyId", "=", id)
    .where("status", "in", ["checking", "available", "expired"])
    .where("misdeliveryAt", "is", null)
    .limit(1)
    .executeTakeFirst();
  return before === undefined;
}

async function filesNamingOthers(
  db: Kysely<DB>,
  { legalEntityId, counterparty }: Recipient,
  fileNames: readonly string[],
): Promise<NamedFile[]> {
  if (
    counterparty.type !== "worker" ||
    legalEntityId === undefined ||
    fileNames.length === 0
  ) {
    return [];
  }
  const workers = await workersOf(db, legalEntityId);
  const own = workers.find(({ id }) => id === counterparty.id);
  const others = workers.filter(({ id }) => id !== counterparty.id);
  return fileNames.flatMap((file) => {
    // Their own name goes first, so that nobody is found within it.
    const words = own
      ? wordsOf(file).replaceAll(wordsOf(own.name), " | ")
      : wordsOf(file);
    const found = others.flatMap(({ name }) => {
      const wanted = wordsOf(name);
      return wanted.trim() !== "" && words.includes(wanted) ? [name] : [];
    });
    return [...new Set(found)].map((worker) => ({ file, worker }));
  });
}

/**
 * `text`'s words, each with a space either side, whatever divides them:
 * without case, accents or apostrophes, as file names often lose them.
 */
const wordsOf = (text: string) =>
  ` ${(
    text
      .normalize("NFKD")
      .replace(/[\p{M}'’]/gu, "")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).join(" ")} `;
