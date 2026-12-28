// Sending as our staff: whether an Operations team member may send to
// someone, the link for each file, and the Transfer once every file has
// arrived. Nothing is kept until then (ADR 0112).
import type { Author, Result } from "@poc/db";
import type { Asker } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { formatOf } from "../lib/file-formats.ts";
import type {
  Recipient,
  SendRefusal,
  SendRequest,
  UploadRequest,
} from "../lib/sending.ts";
import { fileProblem, maxFiles } from "../lib/transfers.ts";
import { type Checks, deployedTimes } from "./checks.server.ts";
import { isConnected } from "./connected.server.ts";
import type { FileStorage, SignedUpload } from "./file-storage.server.ts";
import { type NewFile, startChecking } from "./transfer-status.server.ts";

/**
 * What sending needs: the request's User, FGA, Files' storage, and what has a
 * Transfer checked.
 */
export interface Sender {
  db: Kysely<DB>;
  author: Author;
  asker: Asker;
  storage: FileStorage;
  checks: Checks;
}

/**
 * Why the User can't send to `recipient` now, or `undefined` if they can.
 * Asked before a file is uploaded, so nobody waits to be refused, and again
 * on Send.
 */
async function recipientRefusal(
  { db, asker }: Sender,
  { legalEntityId, counterparty }: Recipient,
): Promise<SendRefusal | undefined> {
  const legalEntity = await db
    .selectFrom("legalEntityCopies")
    .select("operationsTeamId")
    .where("id", "=", legalEntityId)
    .executeTakeFirst();
  if (
    !legalEntity?.operationsTeamId ||
    !(await asker.check(
      `operations_team:${legalEntity.operationsTeamId}`,
      "can_exchange_files",
      { mutation: true },
    ))
  ) {
    return "notPermitted";
  }
  return (await isConnected(db, legalEntityId, counterparty))
    ? undefined
    : "notConnected";
}

/** A link to upload `file` by, once `recipient` and the file are allowed. */
export async function signUpload(
  sender: Sender,
  { file: { name, size, sha256 }, ...recipient }: UploadRequest,
): Promise<Result<SignedUpload, SendRefusal>> {
  const format = formatOf(name);
  if (!format || fileProblem({ name, size })) {
    return { ok: false, failure: "fileNotAllowed" };
  }
  const failure = await recipientRefusal(sender, recipient);
  if (failure) return { ok: false, failure };
  return {
    ok: true,
    value: await sender.storage.signUpload(
      { format, size, sha256 },
      sender.author.id,
    ),
  };
}

/**
 * Makes the Transfer `request` asks for, Checking, once storage says that
 * every one of its files has arrived, and resolves to its id. Everything is
 * checked again, since anything may have changed while they uploaded.
 */
export async function sendTransfer(
  sender: Sender,
  { title, message, files, ...recipient }: SendRequest,
): Promise<Result<string, SendRefusal>> {
  const { db, author, storage, checks } = sender;
  const failure = await recipientRefusal(sender, recipient);
  if (failure) return { ok: false, failure };

  const stored = await storage.arrived(
    files.map(({ receipt }) => receipt),
    author.id,
  );
  const arrived = files.flatMap(({ name, kind }, i): NewFile[] =>
    stored[i] ? [{ ...stored[i], name, kind }] : [],
  );
  const [first, ...rest] = arrived;
  if (!first || arrived.length < files.length) {
    return { ok: false, failure: "notArrived" };
  }
  if (
    arrived.length > maxFiles ||
    arrived.some(
      (file) => formatOf(file.name) !== file.format || fileProblem(file),
    )
  ) {
    return { ok: false, failure: "fileNotAllowed" };
  }

  try {
    const id = await db.transaction().execute(async (trx) => {
      const id = await startChecking(trx, author, {
        ...recipient,
        direction: "out",
        title,
        message: message || null,
        files: [first, ...rest],
      });
      // Before it's kept, as nothing would end Checking without it.
      await checks.schedule(id, deployedTimes.minimum);
      return id;
    });
    return { ok: true, value: id };
  } catch (error) {
    // Pressed twice, or tried again after an answer that never came back:
    // a file is only ever in one Transfer.
    const { constraint } = error as { constraint?: string };
    if (constraint === "transfer_files_storage_key_key") {
      return { ok: false, failure: "alreadySent" };
    }
    throw error;
  }
}
