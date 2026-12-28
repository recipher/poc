// The Transfers that answer a File request: which of them count, who may send
// one, and what each side may know of them.
import type { Result } from "@poc/db";
import type { ExpressionBuilder, Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { FileKind } from "../lib/file-kinds.ts";
import type { AnswerState } from "../lib/file-requests.ts";
import type { SendRefusal } from "../lib/sending.ts";
import type { TransferSide, TransferStatus } from "../lib/transfers.ts";
import { isOnSide } from "./download-access.server.ts";
import type { Sender } from "./recipient.server.ts";
import type { KeptEnds } from "./sending.server.ts";
import { transferRows } from "./transfer-reads.server.ts";
import { isHiddenFrom, isReported, seenBy } from "./visibility.server.ts";

/** The statuses that leave whoever it's to with nothing of what was sent. */
const leftNothing = [
  "refused",
  "recalled",
  "erased",
] as const satisfies TransferStatus[];

/**
 * Whether a Transfer counts as sent, for a query of `transfers`: the one
 * place that says so, of an answer to a File request and of what a
 * Counterparty has had from us before. One Refused, Recalled or Erased left
 * nothing with whoever it's to, and a Misdelivery what was meant for someone
 * else.
 */
export const countsAsSent = (eb: ExpressionBuilder<DB, "transfers">) =>
  eb.and([
    eb("transfers.status", "not in", leftNothing),
    eb("transfers.misdeliveryAt", "is", null),
  ]);

/**
 * Whether anything that counts has been sent in answer to the File request a
 * query has as `fileRequests`, that `side`, or an Administrator, may know of:
 * `answerState`'s "answered", for a query.
 */
export const isAnswered =
  (side: TransferSide | "administrator") =>
  (eb: ExpressionBuilder<DB, "fileRequests">) =>
    eb.exists(
      eb
        .selectFrom("transfers")
        .select("transfers.id")
        .whereRef("transfers.fileRequestId", "=", "fileRequests.id")
        .where(countsAsSent)
        .$if(side !== "administrator", (q) =>
          q.where(seenBy(side as TransferSide)),
        ),
    );

/** A Transfer sent in answer to a File request. */
export interface Answer {
  id: string;
  status: TransferStatus;
  /** Whether it counts, by `countsAsSent`. */
  counts: boolean;
  collected: boolean;
  reported: boolean;
  /** Only for an Administrator: a Misdelivery's receiving side isn't told. */
  misdelivery: boolean;
  /** Its title, or `null` once that's Erased or hidden from the User. */
  title: string | null;
  kinds: FileKind[];
  sentAt: Date;
  /** The Operations team that has it now, or `null` until one does. */
  teamId: string | null;
}

/**
 * What was sent in answer to each of the File requests `ids`, newest first,
 * by the request's id: what `side` may know of, or, for an Administrator,
 * all of it.
 */
export async function answersTo(
  db: Kysely<DB>,
  ids: readonly string[],
  side: TransferSide | "administrator",
): Promise<Map<string, Answer[]>> {
  const answers = new Map<string, Answer[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return answers;
  const rows = await transferRows(db)
    .select((eb) => countsAsSent(eb).as("counts"))
    .where("transfers.fileRequestId", "in", ids)
    .$if(side !== "administrator", (q) => q.where(seenBy(side as TransferSide)))
    .orderBy("transfers.sentAt", "desc")
    .orderBy("transfers.id", "desc")
    .execute();
  if (rows.length === 0) return answers;
  const files = await db
    .selectFrom("transferFiles")
    .select(["transferId", "kind"])
    .where(
      "transferId",
      "in",
      rows.map(({ id }) => id),
    )
    .orderBy("position")
    .execute();
  for (const row of rows) {
    answers.get(row.fileRequestId!)!.push({
      id: row.id,
      status: row.status,
      counts: Boolean(row.counts),
      collected: Boolean(row.collected),
      reported: isReported(row),
      misdelivery: side === "administrator" && row.misdeliveryAt !== null,
      title:
        side !== "administrator" && isHiddenFrom(row, "operations_team")
          ? null
          : row.title,
      kinds: files.flatMap(({ transferId, kind }) =>
        transferId === row.id ? [kind] : [],
      ),
      sentAt: row.sentAt,
      teamId: row.teamId,
    });
  }
  return answers;
}

/** Where `answers` leave their File request. */
export const answerState = (answers: readonly Answer[]): AnswerState => {
  if (answers.some(({ counts }) => counts)) return "answered";
  return answers.some(({ status }) => status === "refused") ? "refused" : null;
};

/**
 * How many of `answers` still count, going by status alone. One marked a
 * Misdelivery once it had Expired is among them, unlike in `answerState`:
 * leaving it out would tell its receiving side, beside its status.
 */
export const answersLeft = (answers: readonly Answer[]): number =>
  answers.filter(
    ({ status }) =>
      !(leftNothing as readonly TransferStatus[]).includes(status),
  ).length;

/**
 * Both ends of an answer to the File request `id`, which says them all, if
 * the User may send one. An Archived Counterparty or Legal Entity, or a
 * Payroll provider that no longer runs its payroll, may still answer one
 * that's Open (ADR 0111), but nobody who isn't one of its people now.
 */
export async function answerEnds(
  { db, asker }: Sender,
  id: string,
): Promise<Result<KeptEnds, SendRefusal>> {
  const request = await db
    .selectFrom("fileRequests")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();
  const counterparty = request && {
    type: request.counterpartyType,
    id: request.counterpartyId,
  };
  if (
    !counterparty ||
    !(await isOnSide(asker, { teamId: null, counterparty }, "counterparty", {
      mutation: true,
    }))
  ) {
    return { ok: false, failure: "notOnSide" };
  }
  if (request.status !== "open") {
    return { ok: false, failure: "requestClosed" };
  }
  return {
    ok: true,
    value: {
      direction: "in",
      counterparty,
      legalEntityId: request.legalEntityId ?? undefined,
      operationsTeamId: request.operationsTeamId ?? undefined,
      fileRequestId: id,
    },
  };
}

/**
 * Whether the File request `id` is still Open, and stays so until `trx` ends:
 * a Transfer answers it before it's closed, or not at all.
 */
export async function isStillOpen(
  trx: Transaction<DB>,
  id: string,
): Promise<boolean> {
  const { status } = await trx
    .selectFrom("fileRequests")
    .select("status")
    .where("id", "=", id)
    .forShare()
    .executeTakeFirstOrThrow();
  return status === "open";
}
