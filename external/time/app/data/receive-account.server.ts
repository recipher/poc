// Time's side of receiving Account's Events: applies them to Time's Copy of
// Accounts, and clears the cached lists of whoever the change moves.
// `receive` (`receive.server.ts`) hands it Account's Events.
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
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { accountUsers } from "./account-users.server.ts";

/**
 * Applies an Account Event to `account_copies` with `applyToCopy`: a higher
 * `version` wins, so a repeat or an older version arriving late changes
 * nothing. `Account added`, `changed`, `archived`, `restored` and
 * `announced` (ADR 0045) apply alike; Archived Accounts stay as rows, and it
 * never deletes. It keeps the Account's Closures and Worked Holidays
 * (ADR 0063) whole, as the Event carries them, where a missing list, from
 * before Accounts had them, means none. Its members it keeps as they were
 * from an Event that carries none, as Worker's Copy does.
 *
 * When the Copy changes, in the same transaction, it clears the cached
 * Worker lists (ADR 0035) of the Account's Owner and members before, read
 * from the Copy before applying and from the Event's `before`, and after,
 * from the Event (ADR 0062): an Owner or member change moves the Account's
 * Workers from one list to another. `Account announced` clears nothing: it
 * changes no record, only fills the Copy.
 */
export async function receiveAccount(
  db: Kysely<DB>,
  event: AccountEvent | AccountAnnouncedEvent,
): Promise<void> {
  const { account, before } = event.detail;
  await db.transaction().execute(async (trx) => {
    const was = await accountUsers(trx, [account.id]);
    const applied = await applyToCopy<DB, "accountCopies">(
      trx,
      "accountCopies",
      {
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
      },
    );
    if (!applied || event.detailType === accountAnnouncedDetailType) return;
    const owners = [account.ownerEmail, before?.ownerEmail].flatMap((email) =>
      typeof email === "string" ? [toEmailKey(email)] : [],
    );
    await listCache<DB>(trx).clear([
      ...new Set([...was, ...owners, ...accountMemberEmails(event.detail)]),
    ]);
  });
}
