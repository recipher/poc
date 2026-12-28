import { type Author, type Seed, SYSTEM } from "@poc/db";
import { addChange } from "@poc/history";
import type { Insertable, Transaction } from "kysely";
import { createHash } from "node:crypto";

import {
  transferFields,
  transferRecord,
} from "../app/data/transfer-history.server.ts";
import { receivingSide } from "../app/lib/downloads.ts";
import { expiryDateOf } from "../app/lib/file-kinds.ts";
import type { TransferStatus } from "../app/lib/transfers.ts";
import {
  type SeededTransfer,
  seededTransfers,
  statusOf,
} from "./seeded-transfers.ts";
import type { DB, TransferFiles } from "./types.ts";

const day = 24 * 60 * 60 * 1000;

/** The statuses whose files are gone. */
const ended: TransferStatus[] = ["refused", "recalled", "expired", "erased"];

/**
 * Files' own Transfers, each once, dated from the day it first runs, ours by
 * System, as Files' seed knows no Operations team's members. Their files are
 * put in storage by `storage/seeded-files.ts`. The moves themselves can't
 * make them, as those are always made now.
 */
export const seedTransfers: Seed<DB> = async (db) => {
  const now = Date.now();
  const held = await db.selectFrom("transfers").select("id").execute();
  for (const seeded of seededTransfers) {
    if (held.some(({ id }) => id === seeded.id)) continue;
    // `runSeed` runs it in a transaction already.
    if (db.isTransaction) await add(db as Transaction<DB>, seeded, now);
    else await db.transaction().execute((trx) => add(trx, seeded, now));
  }
};

async function add(trx: Transaction<DB>, seeded: SeededTransfer, now: number) {
  const { id, moves, file, direction, counterparty, person } = seeded;
  const sentBy: Author = direction === "in" ? person : SYSTEM;
  const status = statusOf(seeded);
  // Each a minute after the one before, as several may share a day, and the
  // first of one that's Checking now.
  const times = moves.map(
    ([, ago], i) => new Date(now - ago * day - (moves.length - 1 - i) * 60_000),
  );
  const timeOf = (wanted: TransferStatus) =>
    times[moves.findIndex(([each]) => each === wanted)] ?? null;
  const sentAt = times[0]!;
  const over = ended.includes(status);
  const erased = status === "erased";

  const row = await trx
    .insertInto("transfers")
    .values({
      id,
      version: moves.length,
      direction,
      counterpartyType: counterparty.type,
      counterpartyId: counterparty.id,
      legalEntityId: seeded.legalEntityId,
      title: seeded.title,
      message: over ? null : "Made up, so there’s nothing to read.",
      status,
      expiresOn: expiryDateOf([file.kind], sentAt),
      sentBy,
      sentAt,
      availableAt: timeOf("available"),
      filesDeletedAt: over ? times.at(-1) : null,
      recallReason: status === "recalled" ? "wrong_file" : null,
      // Which makes it a Misdelivery, as they had all become Available.
      ...(status === "recalled" && {
        misdeliveryAt: timeOf("recalled"),
        misdeliveryBy: sentBy,
        misdeliveryReason: "wrong_file" as const,
      }),
      // As `erase` leaves one, in the title and names it has none of too.
      eraseReason: erased ? "Made up, as somebody’s request might be." : null,
      erasedFrom: erased ? moves.at(-2)![0] : null,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
  const fileRow = {
    id: file.id,
    transferId: id,
    position: 0,
    name: file.name,
    kind: file.kind,
    format: "txt",
    size: Buffer.byteLength(file.contents),
    sha256: erased
      ? null
      : createHash("sha256").update(file.contents).digest("base64"),
    storageKey: file.storageKey,
    refusal: status === "refused" ? "unreadable" : null,
  } satisfies Insertable<TransferFiles>;
  await trx.insertInto("transferFiles").values(fileRow).execute();

  const asOf = (i: number) => {
    const [status] = moves[i]!;
    return transferFields(
      {
        ...row,
        status,
        version: i + 1,
        misdeliveryAt: status === "recalled" ? row.misdeliveryAt : null,
      },
      [
        {
          ...fileRow,
          refusal: status === "refused" ? fileRow.refusal : null,
          malware: null,
        },
      ],
    );
  };
  for (const [i, [move]] of moves.entries()) {
    await addChange(trx, {
      record: transferRecord,
      kind: i === 0 ? "added" : "edited",
      by: i === 0 || move === "recalled" ? sentBy : SYSTEM,
      before: i === 0 ? null : asOf(i - 1),
      after: asOf(i),
    });
    // Dated by the transaction, but it was before now.
    await trx
      .updateTable("history")
      .set({ at: times[i] })
      .where("recordId", "=", id)
      .where("version", "=", i + 1)
      .execute();
    if (move === "available" || move === "recalled") {
      await trx
        .insertInto("transferOpeners")
        .values({
          transferId: id,
          version: i + 1,
          side: "counterparty",
          email: person.email,
          name: person.name,
        })
        .execute();
    }
  }

  const available = timeOf("available");
  if (seeded.collected && available) {
    const by = direction === "out" ? person : SYSTEM;
    await trx
      .insertInto("downloads")
      .values({
        // One for each file, so its own id will do.
        id: file.id,
        fileId: file.id,
        at: new Date(available.getTime() + 60_000),
        side: receivingSide(direction),
        userId: by.id,
        userName: by.name,
        userEmail: by.email,
      })
      .execute();
  }
}
