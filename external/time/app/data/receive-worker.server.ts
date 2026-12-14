// Time's side of receiving Worker's Events: applies them to Time's Copy of
// Workers, and clears the cached lists of whoever the change moves. A move
// Recounts the Worker's Time off to come, and Archiving them cancels their
// Requested Time off.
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
import {
  beforeCalendarChange,
  cancelRequested,
  type RecountCause,
  recount,
  systemCauses,
} from "./recount.server.ts";

/** What a Worker's Working days rest on, of their own. */
interface Placed {
  country: string;
  region: string | null;
  accountId: string | null;
}

/** Why a move from `was` to `is` Recounts, or `undefined` for none. */
function causeOf(was: Placed, is: Placed): RecountCause | undefined {
  if (was.country !== is.country) return systemCauses.countryChanged;
  if (was.region !== is.region) return systemCauses.regionChanged;
  if (was.accountId !== is.accountId) return systemCauses.accountChanged;
  return undefined;
}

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
 * When a newer version moves the Worker's Country, Region or Account,
 * announced or not, it first writes their Open Absence up to `today` by
 * where they were, then applies the Event and Recounts their Time off to
 * come (`recount`) with the cause. When it Archives them, it cancels their
 * Requested Time off (`cancelRequested`), before any Recount; restoring
 * brings nothing back. All in the one transaction.
 *
 * Before it applies a newer Event that changes the Leaving date, it writes
 * the Worker's Open Absence up to `today`, stopping at the old Leaving date
 * (`beforeCalendarChange`), so the days it counted stay counted. A changed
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
    const held = await trx
      .selectFrom("workerCopies")
      .select([
        "country",
        "region",
        "accountId",
        "archived",
        "leavingDate",
        "version",
      ])
      .where("id", "=", worker.id)
      .forUpdate()
      .executeTakeFirst();
    const newer = held !== undefined && held.version < worker.version;
    const cause = newer
      ? causeOf(held, {
          country: worker.country,
          region: worker.region ?? null,
          accountId: worker.accountId,
        })
      : undefined;
    // A changed Leaving date moves where Open Absence stops counting, so it
    // too is written up to today by the old one first.
    if (cause || (newer && held.leavingDate !== leavingDate)) {
      await beforeCalendarChange(trx, [worker.id], today);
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
    if (applied && newer && worker.archived && !held.archived) {
      await cancelRequested(trx, worker.id, today);
    }
    if (applied && cause) await recount(trx, [worker.id], today, cause);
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
