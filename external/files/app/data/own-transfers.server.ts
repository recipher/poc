// Reading Transfers as a Counterparty: only its own side's, and of ours only
// what ADRs 0111, 0114 and 0115 let it know. Everything here reaches an
// outsider's browser, whether or not their page shows it.
import { offsetOf, pageSize, pagesOf, shownPage } from "@poc/db";
import type { ExpressionBuilder, Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { receivingSide } from "../lib/downloads.ts";
import type { FileKind } from "../lib/file-kinds.ts";
import { isRecallable } from "../lib/recalling.ts";
import type {
  FileRefusal,
  TransferDirection,
  TransferStatus,
} from "../lib/transfers.ts";
import {
  type CopiesAnswer,
  copyHolders,
  isAsked,
  isDone,
} from "./deleting-copies.server.ts";
import { downloadRefusal } from "./download-access.server.ts";
import { collectedAt, readDownloads } from "./downloads.server.ts";
import type { OwnCounterparty } from "./own-side.server.ts";
import { type Report, reportsOf } from "./reports.server.ts";
import { snapshot } from "./snapshot.server.ts";
import { transferRecord } from "./transfer-history.server.ts";
import {
  canMark,
  canReport,
  type Misdelivery,
  misdeliveryOf,
  type Recall,
  recallOf,
  transferRows,
} from "./transfer-reads.server.ts";
import { isHiddenFrom, isReported, seenBy } from "./visibility.server.ts";

/** One of its files, as the Counterparty sees it. */
export interface OwnFile {
  id: string;
  kind: FileKind;
  /** Its name, `null` once it's Erased, and size in bytes, both once hidden. */
  name: string | null;
  size: number | null;
  /** Why it had what they sent Refused, if it did. */
  refusal: FileRefusal | null;
  /** When the side it's to first downloaded it, if it has. */
  collectedAt: Date | null;
}

/** A Transfer as the Counterparty sees it, naming none of our people. */
export interface OwnTransfer {
  id: string;
  status: TransferStatus;
  /** Which of the User's Counterparties it's with. */
  counterparty: OwnCounterparty;
  /** Its Operations team's name now, or `null` until it has one. */
  operationsTeam: string | null;
  /**
   * Its title, message and Legal Entity: `null` once they're hidden, and the
   * first two once it's Erased.
   */
  title: string | null;
  message: string | null;
  legalEntity: string | null;
  sentAt: Date;
  /** Which of their own people sent it, or `null` for one of ours. */
  sentBy: string | null;
  /** Why they took back what they sent, if they did: never why we did. */
  recall: Recall | null;
  /** Whether the User may recall it now: one that's Reported is answered. */
  recallable: boolean;
  /** Whether it's Reported, and so waits for its sending side. */
  reported: boolean;
  /** Whether the User may say it isn't for them. */
  reportable: boolean;
  /** Whether the User may answer that it was right, or a mistake. */
  answerable: boolean;
  /** Whether the User may say that it was a mistake, now that it has ended. */
  markable: boolean;
  /** The last time its receiving side said it isn't for them, if it did. */
  report: OwnReport | null;
  /** What they said of a mistake of their own: never that we made one. */
  misdelivery: Omit<Misdelivery, "by"> | null;
  /**
   * How many of our people downloaded a mistake of theirs, and what those
   * have said of their copies: never who they are.
   */
  copies: {
    people: number;
    confirmed: number;
    /** Those an Administrator settled instead. */
    settled: number;
    cannotConfirm: number;
  } | null;
  /** What the User has said of their own copies, if they've any to delete. */
  ownCopies: { answer: CopiesAnswer | null } | null;
  /** Each status it has moved to since, and when, but never by whom. */
  moves: { status: TransferStatus; at: Date }[];
  /** The last day it can be downloaded, `YYYY-MM-DD`. */
  expiresOn: string;
  files: OwnFile[];
  collected: boolean;
  /** Whether the User may download its files now. */
  downloadable: boolean;
  /** Whether that's only for want of an Overseas basis in force. */
  needsOverseasBasis: boolean;
  /** Their own people's Downloads, newest first. */
  downloads: { id: string; fileId: string; at: Date; by: string }[];
}

/** That a Transfer isn't for whoever it's to, as a Counterparty sees it. */
export interface OwnReport {
  at: Date;
  /** Which of their own people said so, or `null` for one of ours. */
  by: string | null;
  note: string | null;
  /** When its sending side said that it was right, if it did. */
  right: { at: Date; note: string | null } | null;
}

export interface OwnTransferPage {
  transfers: OwnTransfer[];
  page: number;
  pages: number;
  total: number;
}

/**
 * Page `page` of the Transfers `own`, the User's Counterparties, sent us
 * (`in`) or were sent (`out`), newest first. Give it only what
 * `listOwnCounterparties` answers.
 */
export async function listOwnTransfers(
  db: Kysely<DB>,
  own: readonly OwnCounterparty[],
  userId: string,
  direction: TransferDirection,
  page: number,
): Promise<OwnTransferPage> {
  if (own.length === 0) return { transfers: [], page: 1, pages: 1, total: 0 };
  return snapshot(db, (trx) => readPage(trx, own, userId, direction, page));
}

/**
 * How many files `own`, the User's Counterparties, may download now that
 * nobody on their side has: by the side, as Collected is, not the person.
 */
export async function countFilesToDownload(
  db: Kysely<DB>,
  own: readonly OwnCounterparty[],
): Promise<number> {
  if (own.length === 0) return 0;
  const rows = await transferRows(db)
    .select((eb) =>
      eb
        .selectFrom("transferFiles")
        .select((each) => each.fn.countAll<string>().as("count"))
        .whereRef("transferFiles.transferId", "=", "transfers.id")
        .where(({ not, exists, selectFrom }) =>
          not(
            exists(
              selectFrom("downloads")
                .select("downloads.id")
                .whereRef("downloads.fileId", "=", "transferFiles.id")
                .where("downloads.side", "=", receivingSide("out")),
            ),
          ),
        )
        .as("left"),
    )
    .where("transfers.direction", "=", "out")
    .where("transfers.status", "=", "available")
    .where(isWith(own))
    .execute();
  return rows
    .filter((row) => !downloadRefusal(row, "counterparty", true))
    .reduce((sum, { left }) => sum + Number(left), 0);
}

/** Whether a Transfer is with one of `own`, for a query of `transfers`. */
export const isWith =
  (own: readonly OwnCounterparty[]) =>
  (eb: ExpressionBuilder<DB, "transfers">) =>
    eb.or(
      own.map(({ type, id }) =>
        eb.and([
          eb("transfers.counterpartyType", "=", type),
          eb("transfers.counterpartyId", "=", id),
        ]),
      ),
    );

/**
 * Every Transfer the people of `own` may know of, whichever side sent it.
 * Give it only what `listOwnCounterparties` answers.
 */
export const ownTransferRows = (
  db: Kysely<DB>,
  own: readonly OwnCounterparty[],
) => transferRows(db).where(isWith(own)).where(seenBy("counterparty"));

async function readPage(
  db: Kysely<DB>,
  own: readonly OwnCounterparty[],
  userId: string,
  direction: TransferDirection,
  page: number,
): Promise<OwnTransferPage> {
  const theirs = ownTransferRows(db, own).where(
    "transfers.direction",
    "=",
    direction,
  );
  const { count } = await db
    .selectFrom(theirs.as("transfer"))
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .executeTakeFirstOrThrow();
  const pages = pagesOf(Number(count), pageSize);
  const shown = shownPage(page, pages);
  const rows = await theirs
    .orderBy("transfers.sentAt", "desc")
    .orderBy("transfers.id", "desc")
    .limit(pageSize)
    .offset(offsetOf(shown, pageSize))
    .execute();
  const ids = rows.map(({ id }) => id);
  const moves = await movesOf(db, ids);
  const files = await filesOf(db, ids);
  const reports = await reportsOf(db, ids);
  const holders = await copyHolders(
    db,
    rows.flatMap(({ id, misdeliveryAt }) => (misdeliveryAt ? [id] : [])),
  );
  const transfers: OwnTransfer[] = [];
  for (const row of rows) {
    const hidden = isHiddenFrom(row, "counterparty");
    // Everything in `own` is a side they're on.
    const refusal = downloadRefusal(row, "counterparty", true);
    const reported = isReported(row);
    const sent = direction === "in";
    const holding = holders.get(row.id);
    const mine = !sent && holding?.find(({ person }) => person.id === userId);
    const misdelivery = sent && misdeliveryOf(row);
    const collected = await collectedAt(db, row);
    const downloads = await readDownloads(db, row.id, {
      side: "counterparty",
    });
    transfers.push({
      id: row.id,
      status: row.status,
      counterparty: own.find(
        ({ type, id }) =>
          type === row.counterpartyType && id === row.counterpartyId,
      )!,
      operationsTeam: row.operationsTeamName,
      title: hidden ? null : row.title,
      message: hidden ? null : row.message,
      legalEntity: hidden ? null : row.legalName,
      sentAt: row.sentAt,
      sentBy: sent ? row.sentBy.name : null,
      recall: sent ? recallOf(row) : null,
      recallable: sent && isRecallable(row.status) && !reported,
      reported,
      reportable: !sent && canReport(row),
      answerable: sent && reported,
      markable: sent && canMark(row),
      report: hidden ? null : reportOf(reports.get(row.id)![0], sent),
      misdelivery: misdelivery
        ? {
            reason: misdelivery.reason,
            note: misdelivery.note,
            at: misdelivery.at,
          }
        : null,
      copies:
        sent && holding
          ? {
              people: holding.length,
              confirmed: holding.filter(({ answer }) => answer?.confirmed)
                .length,
              settled: holding.filter(
                ({ answer, settled }) => settled && !answer?.confirmed,
              ).length,
              cannotConfirm: holding.filter(
                (holder) => holder.answer && !isDone(holder),
              ).length,
            }
          : null,
      ownCopies: mine && isAsked(mine) ? { answer: mine.answer } : null,
      moves: moves
        .filter(({ recordId }) => recordId === row.id)
        .map(({ status, at }) => ({ status, at })),
      expiresOn: row.expiresOn,
      files: files
        .filter(({ transferId }) => transferId === row.id)
        .map(({ id, kind, name, size, refusal }) => ({
          id,
          kind,
          name: hidden ? null : name,
          size: hidden ? null : size,
          refusal,
          collectedAt: collected.get(id) ?? null,
        })),
      collected: Boolean(row.collected),
      downloadable: !refusal,
      needsOverseasBasis: refusal === "noOverseasBasis",
      downloads: downloads.map(({ id, fileId, at, by }) => ({
        id,
        fileId,
        at,
        by: by.name,
      })),
    });
  }
  return { transfers, page: shown, pages, total: Number(count) };
}

/** The last report of a Transfer, without who of ours said anything. */
const reportOf = (
  report: Report | undefined,
  sent: boolean,
): OwnReport | null =>
  report
    ? {
        at: report.at,
        by: sent ? null : report.by.name,
        note: report.note,
        right:
          report.answer?.said === "right"
            ? { at: report.answer.at, note: report.answer.note }
            : null,
      }
    : null;

/** The statuses each Transfer moved to after it was sent, oldest first. */
async function movesOf(
  db: Kysely<DB>,
  ids: readonly string[],
): Promise<(OwnTransfer["moves"][number] & { recordId: string })[]> {
  if (ids.length === 0) return [];
  const changes = await db
    .selectFrom("history")
    .select((eb) => [
      "recordId",
      "at",
      eb
        .ref("after", "->>")
        .key("status" as never)
        .$castTo<TransferStatus | null>()
        .as("status"),
    ])
    .where("recordKind", "=", transferRecord)
    .where("recordId", "in", ids)
    .where("kind", "=", "edited")
    .orderBy("version")
    .execute();
  // A Change with no status is a move to another team, which isn't theirs
  // to know.
  return changes.flatMap(({ recordId, at, status }) =>
    status === null ? [] : [{ recordId, at, status }],
  );
}

async function filesOf(db: Kysely<DB>, ids: readonly string[]) {
  if (ids.length === 0) return [];
  return db
    .selectFrom("transferFiles")
    .select(["id", "transferId", "name", "kind", "size", "refusal"])
    .where("transferId", "in", ids)
    .orderBy("position")
    .execute();
}
