// Transfers whose Checking has ended, as the scanner's answers end it.
import type { FilesEvent } from "@poc/events";
import { memoryPublisher, type Publisher } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { guardDutyMessage } from "../../scanner/guardduty-message.ts";
import type { GuardDutyResult } from "../data/guardduty.server.ts";
import { scanResultsHandler } from "../data/scan-results.server.ts";
import { storedFiles } from "../data/stored-files.server.ts";
import type { FilesData } from "../data/files.server.ts";
import { filesDataOf, sent } from "./data.ts";
import { tagClean, type TestStorage } from "./storage.ts";

const filesOf = (db: Kysely<DB>, transferId: string) =>
  db
    .selectFrom("transferFiles")
    .select(["id", "name", "storageKey"])
    .where("transferId", "=", transferId)
    .orderBy("position")
    .execute();

/** Ends a Transfer's Checking by what the scanner says of its file `name`. */
export async function end(
  db: Kysely<DB>,
  { link }: TestStorage,
  transferId: string,
  status: GuardDutyResult,
  name: string,
  publisher: Publisher<FilesEvent> = memoryPublisher(),
) {
  const { storageKey: key } = (await filesOf(db, transferId)).find(
    (file) => file.name === name,
  )!;
  if (status === "NO_THREATS_FOUND") await tagClean(link, key);
  await scanResultsHandler({
    db,
    files: storedFiles(link),
    lister: { usersOf: async () => [] },
    checks: { schedule: async () => {} },
    scanAgain: async () => {},
    publisher,
    now: () => new Date(Date.now() + 5 * 60 * 1000),
  })(
    guardDutyMessage(
      { bucket: link.bucket, key },
      { status, malware: status === "THREATS_FOUND" ? "Eicar" : undefined },
    ),
  );
}

/**
 * An Available Transfer from the UK Payroll Team, as `sent` makes it, or,
 * `received`, one to the team, or whatever `as` sends: its id, and its files' by name.
 */
export async function available(
  db: Kysely<DB>,
  storage: TestStorage,
  {
    received = false,
    as = filesDataOf(db, storage),
    publisher,
    ...parts
  }: Parameters<typeof sent>[1] & {
    received?: boolean;
    as?: FilesData;
    publisher?: Publisher<FilesEvent>;
  } = {},
) {
  const id = await sent(as, parts);
  if (received) {
    await db
      .updateTable("transfers")
      .set({ direction: "in" })
      .where("id", "=", id)
      .execute();
  }
  const files = await filesOf(db, id);
  for (const { name } of files) {
    await end(db, storage, id, "NO_THREATS_FOUND", name!, publisher);
  }
  return {
    id,
    files: Object.fromEntries(files.map((file) => [file.name!, file.id])),
  };
}
