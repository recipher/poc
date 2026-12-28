// What Home shows of Files (ADR 0108): how much waits for the User, counted
// by what their pages here list, so that the two never disagree.
import type { Asker } from "@poc/fga";
import type { FilesSummary } from "@poc/tools/files-home";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { listOwnCopies } from "./own-copies.server.ts";
import { countUnanswered } from "./own-file-requests.server.ts";
import type { OwnCounterparty } from "./own-side.server.ts";
import { countFilesToDownload } from "./own-transfers.server.ts";
import { countStaffCopies, readToDo } from "./to-do.server.ts";
import { isStaff } from "./transfer-reads.server.ts";

/**
 * What waits for `asker`'s User, each part only for someone on that side.
 * `own` is their Counterparties, all added together. Given `account`, no
 * other Account's files or File requests count: what waits for them as a
 * Worker or Payroll provider member, copies to delete, and our staff's work
 * always do.
 */
export async function countForHome(
  db: Kysely<DB>,
  asker: Asker,
  {
    userId,
    own,
    account,
  }: {
    userId: string;
    own: readonly OwnCounterparty[];
    account: string | null;
  },
): Promise<FilesSummary> {
  const [counterparty, staff] = await Promise.all([
    own.length > 0
      ? countCounterparty(db, { userId, own, account })
      : undefined,
    isStaff(db, asker).then((staff) =>
      staff ? countStaff(db, asker, userId) : undefined,
    ),
  ]);
  return { ...(counterparty && { counterparty }), ...(staff && { staff }) };
}

async function countCounterparty(
  db: Kysely<DB>,
  {
    userId,
    own,
    account,
  }: {
    userId: string;
    own: readonly OwnCounterparty[];
    account: string | null;
  },
): Promise<NonNullable<FilesSummary["counterparty"]>> {
  const narrowed = own.filter(
    ({ type, id }) => account === null || type !== "account" || id === account,
  );
  const [filesToDownload, fileRequests, copies] = await Promise.all([
    countFilesToDownload(db, narrowed),
    countUnanswered(db, narrowed),
    listOwnCopies(db, own, userId),
  ]);
  return { filesToDownload, fileRequests, copiesToDelete: copies.length };
}

async function countStaff(
  db: Kysely<DB>,
  asker: Asker,
  userId: string,
): Promise<NonNullable<FilesSummary["staff"]>> {
  const [{ mistakes, ...rest }, copiesToDelete] = await Promise.all([
    readToDo(db, asker, userId, {}),
    countStaffCopies(db, asker, userId),
  ]);
  return {
    possibleMistakes: mistakes.found,
    toDo: Object.values(rest).reduce((sum, { found }) => sum + found, 0),
    copiesToDelete,
  };
}
