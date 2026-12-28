// Reading Transfers as a Counterparty: only its own side's, and of ours only
// what ADRs 0111, 0114 and 0115 let it know. Everything here reaches an
// outsider's browser, whether or not their page shows it.
import { offsetOf, pageSize, pagesOf, shownPage } from "@poc/db";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { FileKind } from "../lib/file-kinds.ts";
import { isRecallable } from "../lib/recalling.ts";
import type {
  FileRefusal,
  TransferDirection,
  TransferStatus,
} from "../lib/transfers.ts";
import { downloadRefusal } from "./download-access.server.ts";
import { collectedAt, readDownloads } from "./downloads.server.ts";
import type { OwnCounterparty } from "./own-side.server.ts";
import { snapshot } from "./snapshot.server.ts";
import { transferRecord } from "./transfer-history.server.ts";
import {
  type Recall,
  recallOf,
  transferRows,
} from "./transfer-reads.server.ts";
import { isHiddenFrom, seenBy } from "./visibility.server.ts";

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
  /** Whether the User may recall it now. */
  recallable: boolean;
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

export interface OwnTransferPage {
  transfers: OwnTransfer[];
  page: number;
  pages: number;
}

/**
 * Page `page` of the Transfers `own`, the User's Counterparties, sent us
 * (`in`) or were sent (`out`), newest first. Give it only what
 * `listOwnCounterparties` answers.
 */
export async function listOwnTransfers(
  db: Kysely<DB>,
  own: readonly OwnCounterparty[],
  direction: TransferDirection,
  page: number,
): Promise<OwnTransferPage> {
  if (own.length === 0) return { transfers: [], page: 1, pages: 1 };
  return snapshot(db, (trx) => readPage(trx, own, direction, page));
}

async function readPage(
  db: Kysely<DB>,
  own: readonly OwnCounterparty[],
  direction: TransferDirection,
  page: number,
): Promise<OwnTransferPage> {
  const theirs = transferRows(db)
    .where("transfers.direction", "=", direction)
    .where((eb) =>
      eb.or(
        own.map(({ type, id }) =>
          eb.and([
            eb("transfers.counterpartyType", "=", type),
            eb("transfers.counterpartyId", "=", id),
          ]),
        ),
      ),
    )
    .where(seenBy("counterparty"));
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
  const transfers: OwnTransfer[] = [];
  for (const row of rows) {
    const hidden = isHiddenFrom(row, "counterparty");
    // Everything in `own` is a side they're on.
    const refusal = downloadRefusal(row, "counterparty", true);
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
      sentBy: direction === "in" ? row.sentBy.name : null,
      recall: direction === "in" ? recallOf(row) : null,
      recallable: direction === "in" && isRecallable(row.status),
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
  return { transfers, page: shown, pages };
}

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
