// Time's side of receiving Account's Events: applies them to Time's Copy of
// Accounts, clears the cached lists of whoever the change moves, and
// Recounts its Workers' Time off when Archiving or restoring it switches
// their Holidays between Fixed and Floating, or a Type into or out of
// calendar days or its Day count. `receive`
// (`receive.server.ts`) hands it Account's Events.
import {
  type AccountAnnouncedEvent,
  accountAnnouncedDetailType,
  type AccountEvent,
  accountMemberEmails,
  toEmailKey,
} from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { countsAlike } from "../lib/day-counts.ts";
import {
  stackCountedIn,
  holidaysFloatBy,
  stackOf,
} from "../lib/effective-policy.ts";
import { accountEmailKeys, emailKeys } from "./account-email-keys.server.ts";
import { recordWorkersStartedCounting } from "./counting-since.server.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";
import { recountAround, systemCauses } from "./recount.server.ts";
import { workersIn } from "./workers-in.server.ts";

/**
 * The ids of the Account `accountId`'s Workers, Archived or not, whose
 * Holidays switch between Fixed and Floating, or who have a Type come into
 * or out of calendar days or count others of them, when it goes from Archived
 * `was` to `is`: its Policy plays no part while it's Archived, so their
 * Effective Policy may resolve differently (`holidaysFloatBy`).
 */
async function workersSwitched(
  trx: Transaction<DB>,
  accountId: string,
  was: boolean,
  is: boolean,
): Promise<string[]> {
  const workers = await workersIn(trx, { accountId });
  const switched: string[] = [];
  for (const country of new Set(workers.map(({ country }) => country))) {
    const policies = await readPoliciesInUse(trx, country);
    const typeIds = [
      ...new Set(policies.flatMap(({ entries }) => Object.keys(entries))),
    ];
    for (const worker of workers) {
      if (worker.country !== country) continue;
      const before = {
        country,
        region: worker.region,
        accountId,
        accountArchived: was,
      };
      const after = { ...before, accountArchived: is };
      const [stackBefore, stackAfter] = [before, after].map((placed) =>
        stackOf(policies, placed),
      ) as [typeof policies, typeof policies];
      if (
        holidaysFloatBy(policies, before) !==
          holidaysFloatBy(policies, after) ||
        typeIds.some(
          (typeId) =>
            !countsAlike(
              stackCountedIn(stackBefore, typeId),
              stackCountedIn(stackAfter, typeId),
            ),
        )
      ) {
        switched.push(worker.id);
      }
    }
  }
  return switched;
}

/**
 * Applies an Account Event to `account_copies` with `applyToCopy`: a higher
 * `version` wins, so a repeat or an older version arriving late changes
 * nothing. `Account added`, `changed`, `archived`, `restored` and
 * `announced` (ADR 0045) apply alike; Archived Accounts stay as rows, and it
 * never deletes. It keeps the Account's Closures and Worked Holidays
 * (ADR 0063) whole, as the Event carries them, where a missing list, from
 * before Accounts had them, means none, though no Worker's Working days
 * take them (ADR 0082): a change to them Recounts nothing. Its members it
 * keeps as they were from an Event that carries none, as Worker's Copy
 * does.
 *
 * When the Copy changes, in the same transaction, it clears the cached
 * Worker lists (ADR 0035) of the Account's Owner and members before, read
 * from the Copy before applying and from the Event's `before`, and after,
 * from the Event (ADR 0062): an Owner or member change moves the Account's
 * Workers from one list to another. `Account announced` clears nothing: it
 * changes no record, only fills the Copy.
 *
 * Archiving or restoring it, announced or not, counts none of its Workers'
 * days differently, unless its Policy switches their Holidays between
 * Fixed and Floating, or a Type into or out of calendar days or its Day count
 * (`workersSwitched`): for those, it first writes their
 * Open Absence up to `today`, then applies the Event and Recounts their
 * Time off to come (`recount`), with the cause `Account archived` or
 * `restored`.
 */
export async function receiveAccount(
  db: Kysely<DB>,
  event: AccountEvent | AccountAnnouncedEvent,
  today: string,
): Promise<void> {
  const { account, before } = event.detail;
  await db.transaction().execute(async (trx) => {
    const held = await trx
      .selectFrom("accountCopies")
      .select(["archived", "version"])
      .where("id", "=", account.id)
      .forUpdate()
      .executeTakeFirst();
    const switches =
      held !== undefined &&
      held.version < account.version &&
      held.archived !== account.archived;
    const workerIds = switches
      ? await workersSwitched(trx, account.id, held.archived, account.archived)
      : [];
    const emailKeysBefore = await accountEmailKeys(trx, [account.id]);
    const cause = account.archived
      ? systemCauses.accountArchived
      : systemCauses.accountRestored;
    const applied = await recountAround(trx, { workerIds, today, cause }, () =>
      applyToCopy<DB, "accountCopies">(trx, "accountCopies", {
        id: account.id,
        name: account.name,
        // A Country code, as Account keeps it: Events carry it as a string.
        country: account.country as Country,
        // None from a publisher before Accounts had a Region or an Owner.
        region: account.region ?? null,
        ownerEmail: account.ownerEmail ?? null,
        ...(account.members && {
          memberEmails: account.members.map(({ email }) => toEmailKey(email)),
        }),
        closures: JSON.stringify(
          (account.closures ?? []).map(({ date, name }) => ({
            date,
            name: name ?? null,
          })),
        ),
        workedHolidays: JSON.stringify(
          (account.workedHolidays ?? []).map(({ date }) => date),
        ),
        archived: account.archived,
        version: account.version,
      }),
    );
    if (applied && switches) {
      const workers = await workersIn(trx, { accountId: account.id });
      await recordWorkersStartedCounting(
        trx,
        workers.map((worker) => ({
          workerId: worker.id,
          before: {
            country: worker.country,
            region: worker.region,
            accountId: account.id,
            accountArchived: held.archived,
          },
          after: {
            country: worker.country,
            region: worker.region,
            accountId: account.id,
            accountArchived: account.archived,
          },
        })),
        today,
      );
    }
    if (!applied || event.detailType === accountAnnouncedDetailType) return;
    await listCache<DB>(trx).clear([
      ...new Set([
        ...emailKeysBefore,
        ...emailKeys(account.ownerEmail, before?.ownerEmail),
        ...accountMemberEmails(event.detail),
      ]),
    ]);
  });
}
