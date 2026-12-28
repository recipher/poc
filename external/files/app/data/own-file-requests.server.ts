// File requests as a Counterparty sees them: the Open ones asked of it, and
// nothing of who asked. Everything here reaches an outsider's browser,
// whether or not their page shows it.
import { offsetOf, pageSize, pagesOf, shownPage } from "@poc/db";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { FileKind } from "../lib/file-kinds.ts";
import { type AnswerState, isOverdue } from "../lib/file-requests.ts";
import { answersTo, answerState, isAnswered } from "./answers.server.ts";
import { fileRequestRows } from "./file-requests.server.ts";
import type { OwnCounterparty } from "./own-side.server.ts";
import { snapshot } from "./snapshot.server.ts";

/** An Open File request as the Counterparty sees it, naming none of our people. */
export interface OwnFileRequest {
  id: string;
  /** Which of the User's Counterparties it asks. */
  counterparty: OwnCounterparty;
  /** Its Operations team's name now, or `null` until it has one. */
  operationsTeam: string | null;
  legalEntity: string | null;
  title: string;
  kinds: FileKind[];
  /** `YYYY-MM-DD`, or `null` for none. */
  dueOn: string | null;
  overdue: boolean;
  answer: AnswerState;
}

export interface OwnFileRequestPage {
  fileRequests: OwnFileRequest[];
  page: number;
  pages: number;
}

/** The Open ones asked of `own`, the User's Counterparties. */
export const openTo = (db: Kysely<DB>, own: readonly OwnCounterparty[]) =>
  fileRequestRows(db)
    .where("fileRequests.status", "=", "open")
    .where((eb) =>
      eb.or(
        own.map(({ type, id }) =>
          eb.and([
            eb("fileRequests.counterpartyType", "=", type),
            eb("fileRequests.counterpartyId", "=", id),
          ]),
        ),
      ),
    );

/** `rows`, as the people of `own` see them. */
async function seen(
  db: Kysely<DB>,
  own: readonly OwnCounterparty[],
  rows: Awaited<ReturnType<ReturnType<typeof openTo>["execute"]>>,
): Promise<OwnFileRequest[]> {
  const answers = await answersTo(
    db,
    rows.map(({ id }) => id),
    "counterparty",
  );
  return rows.map((row) => ({
    id: row.id,
    counterparty: own.find(
      ({ type, id }) =>
        type === row.counterpartyType && id === row.counterpartyId,
    )!,
    operationsTeam: row.operationsTeamName,
    legalEntity: row.legalName,
    // Only a closed one's can be erased.
    title: row.title!,
    kinds: row.kinds,
    dueOn: row.dueOn,
    overdue: isOverdue(row),
    answer: answerState(answers.get(row.id)!),
  }));
}

/**
 * Page `page` of the Open File requests asked of `own`, the User's
 * Counterparties, the soonest due first. Give it only what
 * `listOwnCounterparties` answers.
 */
export async function listOwnFileRequests(
  db: Kysely<DB>,
  own: readonly OwnCounterparty[],
  page: number,
): Promise<OwnFileRequestPage> {
  if (own.length === 0) return { fileRequests: [], page: 1, pages: 1 };
  return snapshot(db, async (trx) => {
    const { count } = await trx
      .selectFrom(openTo(trx, own).as("request"))
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .executeTakeFirstOrThrow();
    const pages = pagesOf(Number(count), pageSize);
    const shown = shownPage(page, pages);
    const rows = await openTo(trx, own)
      .orderBy("fileRequests.dueOn", (order) => order.asc().nullsLast())
      .orderBy("fileRequests.askedAt", "desc")
      .orderBy("fileRequests.id", "desc")
      .limit(pageSize)
      .offset(offsetOf(shown, pageSize))
      .execute();
    return { fileRequests: await seen(trx, own, rows), page: shown, pages };
  });
}

/**
 * How many of those nothing sent answers yet, and how many are past their due
 * date.
 */
export async function countUnanswered(
  db: Kysely<DB>,
  own: readonly OwnCounterparty[],
): Promise<{ count: number; overdue: number }> {
  if (own.length === 0) return { count: 0, overdue: 0 };
  const rows = await openTo(db, own)
    .where((eb) => eb.not(isAnswered("counterparty")(eb)))
    .execute();
  return {
    count: rows.length,
    overdue: rows.filter((row) => isOverdue(row)).length,
  };
}

/**
 * The File request `id`, to be answered, or `undefined` when it isn't Open or
 * isn't asked of any of `own`, the User's Counterparties.
 */
export async function readOwnFileRequest(
  db: Kysely<DB>,
  own: readonly OwnCounterparty[],
  id: string,
): Promise<OwnFileRequest | undefined> {
  if (own.length === 0) return undefined;
  const rows = await openTo(db, own)
    .where("fileRequests.id", "=", id)
    .execute();
  return (await seen(db, own, rows))[0];
}
