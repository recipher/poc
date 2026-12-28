// Files' Events (ADR 0117), each added to its outbox in the write's own
// transaction, so it commits with the write or not at all, and published once
// it has. Call them last, as each says how things stand when it's added. Each
// names what happened, for the Inbox to tell someone of, and never what was
// sent, that anyone typed, or, but for the one for Administrators, that it's
// a Misdelivery. The platform's forwarder nudges Files' open pages from every
// one, by its id alone (ADR 0068).
import { type Author, newId, SYSTEM } from "@poc/db";
import {
  fileRequestDetailTypes,
  filesReminderDetailTypes,
  type FileRequestEvent,
  type FileRequestSummary,
  type FilesPerson,
  filesSource,
  toEmailKey,
  transferDetailTypes,
  type TransferEvent,
  type TransferHappening,
  type TransferSummary,
} from "@poc/events";
import { addToOutbox } from "@poc/events/server";
import type { Kysely, Selectable, Transaction } from "kysely";

import type { DB, Transfers } from "../../db/types.ts";
import { receivingSide } from "../lib/downloads.ts";
import { nameCounterparties } from "./connected.server.ts";
import { named } from "./named.server.ts";
import type { TransferOpener } from "./openers.server.ts";
import { teamNow } from "./team-now.server.ts";

/**
 * The two sides of a Transfer or File request, by their names now: `teamId`
 * is `teamNow`'s.
 */
async function namedSides(
  db: Kysely<DB>,
  {
    legalEntityId,
    teamId,
    counterpartyType: type,
    counterpartyId: id,
  }: Pick<
    Selectable<Transfers>,
    "counterpartyType" | "counterpartyId" | "legalEntityId"
  > & { teamId: string | null },
) {
  const legalEntity =
    legalEntityId === null
      ? undefined
      : await db
          .selectFrom("legalEntityCopies")
          .select("legalName")
          .where("id", "=", legalEntityId)
          .executeTakeFirst();
  const team =
    teamId === null
      ? undefined
      : await db
          .selectFrom("operationsTeamCopies")
          .select("name")
          .where("id", "=", teamId)
          .executeTakeFirst();
  const [counterparty] = await nameCounterparties(db, [{ type, id }]);
  return {
    counterparty: { type, id, name: counterparty!.name },
    operationsTeam: named(teamId, team?.name),
    legalEntity: named(legalEntityId, legalEntity?.legalName),
  };
}

/** What an Event may say of the Transfer `id`, or `undefined` for none. */
export async function transferSummary(
  db: Kysely<DB>,
  id: string,
): Promise<TransferSummary | undefined> {
  const row = await db
    .selectFrom("transfers")
    .leftJoin(
      "legalEntityCopies",
      "legalEntityCopies.id",
      "transfers.legalEntityId",
    )
    .select((eb) => [
      "direction",
      "counterpartyType",
      "counterpartyId",
      "legalEntityId",
      teamNow("transfers").as("teamId"),
      "fileRequestId",
      "status",
      "sentAt",
      "expiresOn",
      eb
        .selectFrom("transferFiles")
        .select((files) => files.fn.countAll().as("count"))
        .whereRef("transferId", "=", "transfers.id")
        .as("fileCount"),
    ])
    .where("transfers.id", "=", id)
    .executeTakeFirst();
  if (!row) return undefined;
  return {
    direction: row.direction,
    ...(await namedSides(db, row)),
    fileRequestId: row.fileRequestId,
    fileCount: Number(row.fileCount),
    status: row.status,
    sentAt: row.sentAt.toISOString(),
    expiresOn: row.expiresOn,
  };
}

/** Someone's id, and the email that reaches them now. */
async function emailNow(
  db: Kysely<DB>,
  { id, email }: Pick<Author, "id" | "email">,
): Promise<FilesPerson> {
  const held = await db
    .selectFrom("people")
    .select("email")
    .where("id", "=", id)
    .executeTakeFirst();
  return { id, email: toEmailKey(held?.email ?? email) };
}

/**
 * Adds an Event about a Transfer, and, if it answers a File request, one for
 * that one's open pages, which show their answers.
 */
async function announce(
  trx: Transaction<DB>,
  event: TransferEvent,
  fileRequestId: string | null,
): Promise<void> {
  await addToOutbox(trx, event);
  if (fileRequestId !== null) {
    await announceFileRequestUpdated(trx, event.detail.by, fileRequestId);
  }
}

/** The part every Event about the Transfer `id` that says what happened has. */
const happenedTo = async (trx: Transaction<DB>, by: Author, id: string) => ({
  id: newId(),
  by,
  transferId: id,
  transfer: (await transferSummary(trx, id))!,
});

/**
 * Adds `Transfer updated`, for what nobody is told of, which only Files' open
 * pages hear: which Transfer, and nothing of it. It reads nothing, so any
 * role that may add to the outbox can.
 */
export const announceTransferUpdated = (
  trx: Transaction<DB>,
  by: Author,
  { id, fileRequestId }: Pick<Selectable<Transfers>, "id" | "fileRequestId">,
): Promise<void> =>
  announce(
    trx,
    {
      source: filesSource,
      detailType: transferDetailTypes.updated,
      detail: { id: newId(), by, transferId: id },
    },
    fileRequestId,
  );

/** Adds the Event named for what `by` did to the Transfer `id`. */
export async function announceTransfer(
  trx: Transaction<DB>,
  by: Author,
  id: string,
  happened: Exclude<TransferHappening, "arrivedWithNoTeam" | "erased">,
): Promise<void> {
  const detail = await happenedTo(trx, by, id);
  await announce(
    trx,
    { source: filesSource, detailType: transferDetailTypes[happened], detail },
    detail.transfer.fileRequestId,
  );
}

/**
 * Adds `Transfer available`, or, for one from a Counterparty that no
 * Operations team has, `Transfer arrived with no team`, as only
 * Administrators can see it.
 */
export async function announceAvailable(
  trx: Transaction<DB>,
  id: string,
): Promise<void> {
  const detail = await happenedTo(trx, SYSTEM, id);
  const { direction, operationsTeam, fileRequestId } = detail.transfer;
  const nobodys = direction === "in" && operationsTeam === null;
  await announce(
    trx,
    {
      source: filesSource,
      detailType:
        transferDetailTypes[nobodys ? "arrivedWithNoTeam" : "available"],
      detail,
    },
    fileRequestId,
  );
}

/** Adds `Transfer refused`, for whoever sent it, by their email now. */
export async function announceRefused(
  trx: Transaction<DB>,
  { id, sentBy }: Pick<Selectable<Transfers>, "id" | "sentBy">,
): Promise<void> {
  const detail = await happenedTo(trx, SYSTEM, id);
  await announce(
    trx,
    {
      source: filesSource,
      detailType: transferDetailTypes.refused,
      detail: { ...detail, sender: await emailNow(trx, sentBy) },
    },
    detail.transfer.fileRequestId,
  );
}

/**
 * Adds `Transfer recalled`, with its sender when someone else recalled it,
 * and whom on its receiving side `Copies to delete` has told instead.
 */
export async function announceRecalled(
  trx: Transaction<DB>,
  by: Author,
  { id, sentBy }: Pick<Selectable<Transfers>, "id" | "sentBy">,
  toldApart: string[],
): Promise<void> {
  const detail = await happenedTo(trx, by, id);
  await announce(
    trx,
    {
      source: filesSource,
      detailType: transferDetailTypes.recalled,
      detail: {
        ...detail,
        sender: sentBy.id === by.id ? null : await emailNow(trx, sentBy),
        toldApart,
      },
    },
    detail.transfer.fileRequestId,
  );
}

/**
 * Adds `Transfer became a Misdelivery`, for Administrators, and a `Copies to
 * delete` for each person who downloaded it on its receiving side and is
 * still on it, by `openers`, who are now: their emails. Someone who has left
 * can't open Files to answer (ADR 0116).
 */
export async function announceMisdelivery(
  trx: Transaction<DB>,
  by: Author,
  { id, direction }: Pick<Selectable<Transfers>, "id" | "direction">,
  openers: readonly TransferOpener[],
): Promise<string[]> {
  await announceTransfer(trx, by, id, "misdelivered");
  const side = receivingSide(direction);
  const still = new Set(
    openers.flatMap((opener) => (opener.side === side ? [opener.email] : [])),
  );
  const holders = await trx
    .selectFrom("downloads")
    .innerJoin("transferFiles", "transferFiles.id", "downloads.fileId")
    .select(["downloads.userId as id", "downloads.userEmail as email"])
    .distinctOn("downloads.userId")
    .where("transferFiles.transferId", "=", id)
    .where("downloads.side", "=", side)
    .orderBy("downloads.userId")
    .orderBy("downloads.at", "desc")
    .execute();
  const asked: string[] = [];
  for (const holder of holders) {
    const person = await emailNow(trx, holder);
    if (!still.has(person.email)) continue;
    await addToOutbox(trx, {
      source: filesSource,
      detailType: transferDetailTypes.copiesToDelete,
      detail: { ...(await happenedTo(trx, by, id)), person },
    });
    asked.push(person.email);
  }
  return asked;
}

/**
 * Adds `Transfer erased`, for both sides of one that was Available, whose
 * `transfer` was read before, since the role that Erases may read none of it.
 */
export const announceErased = (
  trx: Transaction<DB>,
  by: Author,
  id: string,
  transfer: TransferSummary,
): Promise<void> =>
  announce(
    trx,
    {
      source: filesSource,
      detailType: transferDetailTypes.erased,
      detail: {
        id: newId(),
        by,
        transferId: id,
        transfer: { ...transfer, status: "erased" },
      },
    },
    transfer.fileRequestId,
  );

/** What an Event may say of the File request `id`. */
async function fileRequestSummary(
  trx: Transaction<DB>,
  id: string,
): Promise<FileRequestSummary> {
  const row = await trx
    .selectFrom("fileRequests")
    .leftJoin(
      "legalEntityCopies",
      "legalEntityCopies.id",
      "fileRequests.legalEntityId",
    )
    .select([
      "counterpartyType",
      "counterpartyId",
      "legalEntityId",
      teamNow("fileRequests").as("teamId"),
      "status",
      "dueOn",
      "askedAt",
    ])
    .where("fileRequests.id", "=", id)
    .executeTakeFirstOrThrow();
  return {
    ...(await namedSides(trx, row)),
    status: row.status,
    dueOn: row.dueOn,
    askedAt: row.askedAt.toISOString(),
  };
}

/** The part every Event that says what happened to the File request `id` has. */
const happenedToRequest = async (
  trx: Transaction<DB>,
  by: Author,
  id: string,
) => ({
  id: newId(),
  by,
  fileRequestId: id,
  fileRequest: await fileRequestSummary(trx, id),
});

/** Adds the Event for its Counterparty about the File request `id`. */
export async function announceFileRequest(
  trx: Transaction<DB>,
  by: Author,
  id: string,
  happened: "made" | "cancelled" | { edited: { dueOnMoved: boolean } },
): Promise<void> {
  const detail = await happenedToRequest(trx, by, id);
  const event: FileRequestEvent =
    typeof happened === "string"
      ? {
          source: filesSource,
          detailType: fileRequestDetailTypes[happened],
          detail,
        }
      : {
          source: filesSource,
          detailType: fileRequestDetailTypes.edited,
          detail: { ...detail, ...happened.edited },
        };
  await addToOutbox(trx, event);
}

/** Adds `File request updated`, as `announceTransferUpdated`. */
export const announceFileRequestUpdated = (
  trx: Transaction<DB>,
  by: Author,
  id: string,
): Promise<void> =>
  addToOutbox(trx, {
    source: filesSource,
    detailType: fileRequestDetailTypes.updated,
    detail: { id: newId(), by, fileRequestId: id },
  });

// The reminders (ADR 0116), all by System. They change nothing, so a Transfer
// that answers a File request sends nothing for that one's open pages.

/**
 * Adds `File request due soon`, or `File request overdue`, with whether
 * anything has answered it.
 */
export async function announceFileRequestReminder(
  trx: Transaction<DB>,
  id: string,
  reminder: "dueSoon" | { overdue: { answered: boolean } },
): Promise<void> {
  const detail = await happenedToRequest(trx, SYSTEM, id);
  await addToOutbox(
    trx,
    reminder === "dueSoon"
      ? {
          source: filesSource,
          detailType: filesReminderDetailTypes.fileRequestDueSoon,
          detail,
        }
      : {
          source: filesSource,
          detailType: filesReminderDetailTypes.fileRequestOverdue,
          detail: { ...detail, ...reminder.overdue },
        },
  );
}

/** Adds `Transfer expiring`, with its sender, by their email now. */
export async function announceExpiring(
  trx: Transaction<DB>,
  { id, sentBy }: Pick<Selectable<Transfers>, "id" | "sentBy">,
): Promise<void> {
  await addToOutbox(trx, {
    source: filesSource,
    detailType: filesReminderDetailTypes.transferExpiring,
    detail: {
      ...(await happenedTo(trx, SYSTEM, id)),
      sender: await emailNow(trx, sentBy),
    },
  });
}

/** Adds `Transfer report unanswered`. */
export async function announceReportUnanswered(
  trx: Transaction<DB>,
  id: string,
): Promise<void> {
  await addToOutbox(trx, {
    source: filesSource,
    detailType: filesReminderDetailTypes.reportUnanswered,
    detail: await happenedTo(trx, SYSTEM, id),
  });
}

/** Adds a `Copies unanswered` for each of `people`, by their emails now. */
export async function announceCopiesUnanswered(
  trx: Transaction<DB>,
  id: string,
  people: readonly Pick<Author, "id" | "email">[],
): Promise<void> {
  for (const person of people) {
    await addToOutbox(trx, {
      source: filesSource,
      detailType: filesReminderDetailTypes.copiesUnanswered,
      detail: {
        ...(await happenedTo(trx, SYSTEM, id)),
        person: await emailNow(trx, person),
      },
    });
  }
}
