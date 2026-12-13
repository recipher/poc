// Time's side of receiving Worker's Events: applies them to Time's Copy of
// Workers, and clears the cached lists of whoever the change moves.
// `receive` (`receive.server.ts`) hands it Worker's Events.
import {
  type WorkerAnnouncedEvent,
  workerAnnouncedDetailType,
  type WorkerEvent,
} from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { accountEmailKeys, emailKeys } from "./account-email-keys.server.ts";
import { writeOpenAbsence } from "./time-off.server.ts";

/**
 * Applies a Worker Event to `worker_copies` with `applyToCopy`: the whole
 * Worker but its audit fields, where a higher `version` wins, so a repeat
 * or an older version arriving late changes nothing. `Worker added`,
 * `changed`, `archived`, `restored` and `announced` apply alike; Archived
 * Workers stay as rows, and it never deletes.
 *
 * When the Copy changes, in the same transaction, it clears the cached
 * Worker lists (ADR 0035) of the Worker themself, by their email before and
 * after, and of the Owners and Account members of their Account before and
 * after, read from Time's Copy of Accounts: who may view a Worker follows
 * their email and Account. Worker drains its tuples before it publishes, so
 * FGA already has the change. `Worker announced` clears nothing: it changes
 * no record, only fills the Copy.
 *
 * Before it applies a newer Event that changes the Leaving date, it writes
 * the Worker's Open Absence up to `today`, stopping at the old Leaving date
 * (`writeOpenAbsence`), so the days it counted stay counted. A changed
 * Leaving date or Start date stores and recounts nothing else, and writes
 * no Change and no Event: Entitlements and Balances follow when read.
 */
export async function receiveWorker(
  db: Kysely<DB>,
  event: WorkerEvent | WorkerAnnouncedEvent,
  today: string,
): Promise<void> {
  const { worker, before } = event.detail;
  const leavingDate = worker.leavingDate ?? null;
  await db.transaction().execute(async (trx) => {
    const copy = await trx
      .selectFrom("workerCopies")
      .select(["leavingDate", "version"])
      .where("id", "=", worker.id)
      .forUpdate()
      .executeTakeFirst();
    if (
      copy &&
      worker.version > copy.version &&
      copy.leavingDate !== leavingDate
    ) {
      await writeOpenAbsence(trx, worker.id, today);
    }
    const applied = await applyToCopy<DB, "workerCopies">(trx, "workerCopies", {
      id: worker.id,
      name: worker.name,
      role: worker.role,
      location: worker.location,
      status: worker.status,
      email: worker.email,
      // A Country code, as Worker keeps it: Events carry it as a string.
      country: worker.country as Country,
      // None from a publisher before Workers had a Region or Pay group.
      region: worker.region ?? null,
      startDate: worker.startDate,
      // None from a publisher before Workers had a Leaving date.
      leavingDate,
      accountId: worker.accountId,
      payGroupId: worker.payGroupId ?? null,
      archived: worker.archived,
      version: worker.version,
    });
    if (!applied || event.detailType === workerAnnouncedDetailType) return;
    const accounts = [worker.accountId, before?.accountId].filter(
      (id) => typeof id === "string",
    );
    await listCache<DB>(trx).clear([
      ...new Set([
        ...emailKeys(worker.email, before?.email),
        ...(await accountEmailKeys(trx, accounts)),
      ]),
    ]);
  });
}
