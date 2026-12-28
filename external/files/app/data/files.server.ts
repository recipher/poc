// Files' data (the seam every loader and action reads and writes through):
// `createFilesData`, for one request's User, set on `filesDataContext` by the
// root's middleware. Each area's own module does the work.
import { type Author, authorOf, type Result } from "@poc/db";
import type { Asker } from "@poc/fga";
import type { Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import type {
  SendRefusal,
  SendRequest,
  UploadRequest,
} from "../lib/sending.ts";
import type { Checks } from "./checks.server.ts";
import type { Counterparty } from "./connected.server.ts";
import type { FileStorage, SignedUpload } from "./file-storage.server.ts";
import {
  listCounterparties,
  listLegalEntities,
} from "./send-choices.server.ts";
import { sendTransfer, signUpload } from "./sending.server.ts";
import {
  listTransfers,
  type Named,
  readTransfer,
  type Transfer,
  type TransferPage,
} from "./transfer-reads.server.ts";

export type { Counterparty, Named, SignedUpload, Transfer, TransferPage };
export type { TransferListing } from "./transfer-reads.server.ts";

export interface FilesData {
  /**
   * Page `page` of the Transfers the User may see, newest first: their
   * Operations teams', or every one for an Administrator.
   */
  listTransfers(page?: number): Promise<TransferPage>;
  /**
   * The Transfer `id`, or `undefined` when there's none or the User may not
   * see it. Its message is only for its team's members.
   */
  readTransfer(id: string): Promise<Transfer | undefined>;
  /**
   * The Legal Entities the User may send about, by name: none unless they're
   * a member of an Operations team, whoever else they are.
   */
  listLegalEntities(): Promise<Named[]>;
  /** Whom the User may send to about a Legal Entity, by name. */
  listCounterparties(legalEntityId: string): Promise<Counterparty[]>;
  /** A link to upload one file by, if it and its recipient are allowed. */
  signUpload(
    request: UploadRequest,
  ): Promise<Result<SignedUpload, SendRefusal>>;
  /**
   * Sends a Transfer, as our staff, of files already uploaded: checks
   * everything again, makes it, Checking, and resolves to its id.
   */
  send(request: SendRequest): Promise<Result<string, SendRefusal>>;
}

/** The request's Files data, set by the root's middleware. */
export const filesDataContext = createContext<FilesData>();

/**
 * Files' data, read and written as `user` and asked of FGA through `asker`,
 * the request's User's (ADR 0036), with its files in `storage`, and what's
 * sent checked through `checks`. Each throws `FgaUnavailable` when FGA doesn't answer, never a "no".
 */
export function createFilesData(
  db: Kysely<DB>,
  {
    user,
    asker,
    storage,
    checks,
  }: { user: Author; asker: Asker; storage: FileStorage; checks: Checks },
): FilesData {
  const sender = { db, author: authorOf(user), asker, storage, checks };
  return {
    listTransfers: (page = 1) => listTransfers(db, asker, page),
    readTransfer: (id) => readTransfer(db, asker, id),
    listLegalEntities: () => listLegalEntities(db, asker),
    listCounterparties: (legalEntityId) =>
      listCounterparties(db, asker, legalEntityId),
    signUpload: (request) => signUpload(sender, request),
    send: (request) => sendTransfer(sender, request),
  };
}
