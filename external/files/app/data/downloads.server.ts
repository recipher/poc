// Downloads (ADR 0114): handing a file over, which is always kept first, and
// what's kept of it. `files_app` may add a Download and never change one.
import { type Author, newId, type Result } from "@poc/db";
import type { FilesEvent } from "@poc/events";
import { drainAfterWrite, type Publisher } from "@poc/events/server";
import type { Asker } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { type DownloadRefusal, receivingSide } from "../lib/downloads.ts";
import type { TransferDirection, TransferSide } from "../lib/transfers.ts";
import { downloadRefusal, isOnSide } from "./download-access.server.ts";
import type { FileStorage } from "./file-storage.server.ts";
import { announceTransferUpdated } from "./files-events.server.ts";
import { asTeamsMove, checkTeam, teamNow } from "./team-now.server.ts";

/** Which file someone asks for, and as which side of its Transfer. */
export interface DownloadRequest {
  fileId: string;
  side: TransferSide;
}

/** Where a request came from: each `null` when it isn't known. */
export interface RequestedFrom {
  networkAddress: string | null;
  /** What the browser calls itself. */
  browser: string | null;
}

/** A Download, as those who may see it do. */
export interface Download {
  id: string;
  fileId: string;
  at: Date;
  side: TransferSide;
  /** Who, as they were then. */
  by: Author;
  /** For Administrators alone, and gone after a year. */
  from: RequestedFrom | null;
}

/** Who reads a Transfer's Downloads. */
export type DownloadsReader =
  | { side: "operations_team"; administrator: boolean }
  | { side: "counterparty" };

/** Says in the server's log alone that a Download was refused, with ids only. */
export function logRefusedDownload(
  fileId: string,
  userId: string,
  refusal: DownloadRefusal,
) {
  console.info(
    `Refused a Download of file ${fileId} to User ${userId}: ${refusal}`,
  );
}

/**
 * Hands the User one file: keeps the Download, and once that has committed
 * resolves to a link that saves the file, for the page that asked alone.
 * Throws, giving no link, when the Download can't be kept.
 */
export const downloadFile = (
  by: Downloading,
  request: DownloadRequest,
  from: RequestedFrom,
): Promise<Result<string, DownloadRefusal>> =>
  asTeamsMove(() => download(by, request, from));

/** Who downloads, and what that needs. */
interface Downloading {
  db: Kysely<DB>;
  author: Author;
  asker: Asker;
  storage: FileStorage;
  publisher: Publisher<FilesEvent>;
}

async function download(
  { db, author, asker, storage, publisher }: Downloading,
  { fileId, side }: DownloadRequest,
  { networkAddress, browser }: RequestedFrom,
): Promise<Result<string, DownloadRefusal>> {
  const refuse = (failure: DownloadRefusal) => {
    logRefusedDownload(fileId, author.id, failure);
    return { ok: false, failure } as const;
  };
  const file = await db
    .selectFrom("transferFiles")
    .innerJoin("transfers", "transfers.id", "transferFiles.transferId")
    .leftJoin(
      "legalEntityCopies",
      "legalEntityCopies.id",
      "transfers.legalEntityId",
    )
    .select([
      "transferFiles.name",
      "transferFiles.storageKey",
      "transferFiles.transferId",
      "transfers.fileRequestId",
      "transfers.counterpartyType",
      "transfers.counterpartyId",
      teamNow("transfers").as("teamId"),
    ])
    .where("transferFiles.id", "=", fileId)
    .executeTakeFirst();
  if (!file) return refuse("notPermitted");
  // Asked before the row is locked, as FGA may take a while, and as a change
  // is: someone just removed mustn't get a file while FGA's reads lag.
  const onSide = await isOnSide(
    asker,
    {
      teamId: file.teamId,
      counterparty: { type: file.counterpartyType, id: file.counterpartyId },
    },
    side,
    { mutation: true },
  );
  let collected = false;
  const refusal = await db.transaction().execute(async (trx) => {
    // Held until the Download commits, so it's either before a recall or
    // refused by it, and two people can still download at once.
    const transfer = await trx
      .selectFrom("transfers")
      .leftJoin("payrollProviderCopies", (join) =>
        join
          .onRef("payrollProviderCopies.id", "=", "transfers.counterpartyId")
          .on("transfers.counterpartyType", "=", "payroll_provider"),
      )
      .select([
        "transfers.direction",
        "transfers.status",
        "transfers.expiresOn",
        "transfers.availableAt",
        "transfers.reportedAt",
        "transfers.erasedFrom",
        "transfers.counterpartyType",
        "payrollProviderCopies.country as providerCountry",
        "payrollProviderCopies.overseasBasisCountry",
        "payrollProviderCopies.overseasBasisReviewDate",
      ])
      .where("transfers.id", "=", file.transferId)
      .forShare("transfers")
      .executeTakeFirstOrThrow();
    await checkTeam(trx, "transfers", file.transferId, file.teamId);
    const refusal = downloadRefusal(transfer, side, onSide);
    if (refusal) return refusal;
    collected =
      receivingSide(transfer.direction) === side &&
      !(await trx
        .selectFrom("downloads")
        .select("id")
        .where("fileId", "=", fileId)
        .where("side", "=", side)
        .limit(1)
        .executeTakeFirst());
    await trx
      .insertInto("downloads")
      .values({
        id: newId(),
        fileId,
        at: new Date(),
        side,
        userId: author.id,
        userName: author.name,
        userEmail: author.email,
        networkAddress,
        browser,
      })
      .execute();
    if (collected) {
      await announceTransferUpdated(trx, author, {
        id: file.transferId,
        fileRequestId: file.fileRequestId,
      });
    }
    return undefined;
  });
  if (refusal) return refuse(refusal);
  // Only then, so that no other Download waits for the Bus.
  if (collected) await drainAfterWrite(db, publisher);
  const { storageKey: key, name } = file;
  // Had it been Erased before its name was read, it was refused above.
  return { ok: true, value: await storage.signDownload({ key, name: name! }) };
}

/**
 * The Downloads of a Transfer's files that `reader` may see, newest first:
 * all of them for our staff, and for a Counterparty only its own people's.
 * What it may know of ours is `collectedAt`.
 */
export async function readDownloads(
  db: Kysely<DB>,
  transferId: string,
  reader: DownloadsReader,
): Promise<Download[]> {
  const administrator =
    reader.side === "operations_team" && reader.administrator;
  const rows = await db
    .selectFrom("downloads")
    .innerJoin("transferFiles", "transferFiles.id", "downloads.fileId")
    .selectAll("downloads")
    .where("transferFiles.transferId", "=", transferId)
    .$if(reader.side === "counterparty", (q) =>
      q.where("downloads.side", "=", "counterparty"),
    )
    .orderBy("downloads.at", "desc")
    .orderBy("downloads.id", "desc")
    .execute();
  return rows.map(({ id, fileId, at, side, ...row }) => ({
    id,
    fileId,
    at,
    side,
    by: { id: row.userId, name: row.userName, email: row.userEmail },
    from: administrator
      ? { networkAddress: row.networkAddress, browser: row.browser }
      : null,
  }));
}

/**
 * When each of a Transfer's files was first Collected, by the file's id: by
 * the side it's to, as the sender's own Downloads don't count. Either side
 * may know this.
 */
export async function collectedAt(
  db: Kysely<DB>,
  transfer: { id: string; direction: TransferDirection },
): Promise<Map<string, Date>> {
  const rows = await db
    .selectFrom("downloads")
    .innerJoin("transferFiles", "transferFiles.id", "downloads.fileId")
    .select((eb) => ["downloads.fileId", eb.fn.min("downloads.at").as("at")])
    .where("transferFiles.transferId", "=", transfer.id)
    .where("downloads.side", "=", receivingSide(transfer.direction))
    .groupBy("downloads.fileId")
    .execute();
  return new Map(rows.map(({ fileId, at }) => [fileId, at]));
}
