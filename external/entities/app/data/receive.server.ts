// Entities' side of receiving Events (`@poc/events`, ADR 0043): applies
// Account's Events to Entities' read-only Copy of Accounts, which Belongs
// to, the list's filter and a Legal Entity's page read, and Holidays'
// Country-year snapshots to its Copy of Holidays, which Schedules read
// (ADR 0055). `EntitiesSubscriber`'s handler (`db/subscriber.ts`) calls it,
// as `entities_app`, and the e2e setup calls it with a hand-made Event.
import {
  type AccountDetail,
  accountMemberEmails,
  accountSource,
  holidaysSource,
  toEmailKey,
} from "@poc/events";
import { applyToCopy, type ReceivedEvent } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { applyCountryYears } from "./holiday-country-years.server.ts";

/**
 * Applies an Account Event to `account_copies` with `applyToCopy`: a higher
 * `version` wins, so a repeat or an older version arriving late changes
 * nothing. `Account added`, `changed`, `archived` and `restored`, and
 * `Account announced` (ADR 0045), apply alike; Archived Accounts stay as
 * rows, and it never deletes.
 *
 * Applies a Holidays snapshot, `Holidays changed` or `Holidays announced`
 * alike, to `holiday_country_years` (`applyCountryYears`): it replaces the
 * Country-year whole when its `version` is higher, and holds one with no
 * Holidays as it holds any other. Every other App's Events are ignored.
 *
 * It clears the cached Legal Entities lists (ADRs 0035, 0062) of the
 * Account's Owner and members before and after, whose Accounts the Event
 * may have changed, and so which Legal Entities they may view.
 *
 * It nudges nobody: Entities' pages refetch on navigation, and a save checks
 * the Account's current state in the Copy.
 */
export async function receive(
  db: Kysely<DB>,
  event: ReceivedEvent,
): Promise<void> {
  if (event.source === holidaysSource) {
    const { country, year, version, holidays } = event.detail;
    await applyCountryYears(db, [{ country, year, version, holidays }]);
    return;
  }
  if (event.source !== accountSource) return;
  const { id, name, country, archived, version } = event.detail.account;
  await applyToCopy(db, "accountCopies", {
    id,
    name,
    country,
    archived,
    version,
  });
  await listCache(db).clear(usersOf(event.detail));
}

/**
 * The Owners and Account members of an Account Event's Account before and
 * after, as keys. `before` names the Owner only when they changed.
 */
function usersOf(detail: AccountDetail): string[] {
  const ownerBefore = detail.before?.ownerEmail;
  const owners = [
    detail.account.ownerEmail,
    typeof ownerBefore === "string" ? ownerBefore : undefined,
  ].flatMap((email) => (email ? [toEmailKey(email)] : []));
  return [...new Set([...owners, ...accountMemberEmails(detail)])];
}
