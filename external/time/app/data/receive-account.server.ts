// Time's side of receiving Account's Events: applies them to Time's Copy of
// Accounts, clears the cached lists of whoever the change moves, and
// Recounts its Workers' Time off when what counting reads of it changes.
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
import { accountEmailKeys, emailKeys } from "./account-email-keys.server.ts";
import {
  beforeCalendarChange,
  type RecountCause,
  recount,
  systemCauses,
} from "./recount.server.ts";

/** What counting reads of an Account: nothing while it's Archived. */
interface Counted {
  country: string;
  archived: boolean;
  closures: readonly string[];
  workedHolidays: readonly string[];
}

/** What counting reads of an Account, its dates in order. */
const countedOf = (account: {
  country: string;
  archived: boolean;
  closures: readonly { date: string }[];
  workedHolidays: readonly string[];
}): Counted => ({
  country: account.country,
  archived: account.archived,
  closures: account.closures.map(({ date }) => date).sort(),
  workedHolidays: [...account.workedHolidays].sort(),
});

/**
 * Why a change from `before` (none when the Copy didn't hold the Account)
 * to `after` Recounts its Workers' Time off, or `undefined` when counting
 * reads it no differently.
 */
function causeOf(
  before: Counted | undefined,
  after: Counted,
): RecountCause | undefined {
  const was = before ?? {
    country: after.country,
    archived: false,
    closures: [],
    workedHolidays: [],
  };
  if (was.archived !== after.archived) {
    return after.archived
      ? systemCauses.accountArchived
      : systemCauses.accountRestored;
  }
  if (after.archived) return undefined;
  if (was.closures.join() !== after.closures.join()) {
    return systemCauses.closureChanged;
  }
  if (
    was.country !== after.country ||
    was.workedHolidays.join() !== after.workedHolidays.join()
  ) {
    return systemCauses.workedHolidayChanged;
  }
  return undefined;
}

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
 *
 * When the Copy changes what counting reads of the Account (its Closures,
 * its Worked Holidays or Country, its being Archived), announced or not,
 * it first writes its Workers' Open Absence up to `today` by the Account
 * as it was, then applies the Event and Recounts their Time off to come
 * (`recount`), with the cause: `Account archived` or `restored`, else
 * `Closure changed`, else `Worked Holiday changed`.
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
      .select(["country", "archived", "closures", "workedHolidays", "version"])
      .where("id", "=", account.id)
      .forUpdate()
      .executeTakeFirst();
    const cause =
      held && held.version >= account.version
        ? undefined
        : causeOf(
            held && countedOf(held),
            countedOf({
              country: account.country,
              archived: account.archived,
              closures: account.closures ?? [],
              workedHolidays: (account.workedHolidays ?? []).map(
                ({ date }) => date,
              ),
            }),
          );
    const workerIds = cause
      ? (
          await trx
            .selectFrom("workerCopies")
            .select("id")
            .where("accountId", "=", account.id)
            .execute()
        ).map(({ id }) => id)
      : [];
    await beforeCalendarChange(trx, workerIds, today);
    const emailKeysBefore = await accountEmailKeys(trx, [account.id]);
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
    if (applied && cause) await recount(trx, workerIds, today, cause);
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
