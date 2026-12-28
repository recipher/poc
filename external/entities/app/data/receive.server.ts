// Entities' side of receiving Events (`@poc/events`, ADR 0043): applies
// Account's Events to Entities' read-only Copy of Accounts, which Belongs
// to, the list's filter and a Legal Entity's page read, and Holidays'
// Country-year snapshots to its Copy of Holidays, which Schedules read
// (ADR 0055), and its Working weeks to its Copy of those, which Schedules
// read too (ADR 0122), and moves members' emails on Settings' `Email changed` (ADRs
// 0109, 0110). `EntitiesSubscriber`'s handler (`db/subscriber.ts`) calls it,
// as `entities_app`, and the e2e setup calls it with a hand-made Event.
import {
  type AccountDetail,
  accountMemberEmails,
  accountSource,
  holidaysSource,
  isWorkingWeekEvent,
  settingsSource,
  toEmailKey,
  workerSource,
} from "@poc/events";
import { applyToCopy, type ReceivedEvent } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { applyCountryYears } from "./holiday-country-years.server.ts";
import type { MemberWrites } from "./member-writes.server.ts";
import { moveOperationsTeamMember } from "./operations-team-members.server.ts";
import { movePayrollProviderMember } from "./payroll-provider-members.server.ts";
import { applyWorker } from "./worker-copies.server.ts";
import { applyWorkingWeek } from "./working-week-copies.server.ts";

/**
 * Applies an Account Event to `account_copies` with `applyToCopy`: a higher
 * `version` wins, so a repeat or an older version arriving late changes
 * nothing. `Account added`, `changed`, `archived` and `restored`, and
 * `Account announced` (ADR 0045), apply alike; Archived Accounts stay as
 * rows, and it never deletes. It keeps the Account's Closures and Worked
 * Holidays (ADR 0063) whole, as the Event carries them: an Event without
 * them, from before Accounts had them, means none.
 *
 * Applies a Holidays snapshot, `Holidays changed` or `Holidays announced`
 * alike, to `holiday_country_years` (`applyCountryYears`): it replaces the
 * Country-year whole when its `version` is higher, and holds one with no
 * Holidays as it holds any other.
 *
 * Applies Holidays' Working week Events, `Working week added`, `changed`
 * and `announced` alike, to `working_week_copies` (`applyWorkingWeek`), by
 * Country and `version`. Entities' own (`poc.entities`) are ignored, as
 * their versions aren't Holidays'.
 *
 * Applies a Worker Event, `Worker added`, `changed`, `archived`,
 * `restored` and `announced` (ADR 0045) alike, to `worker_copies` (`applyWorker`, ADR 0064), by
 * `version` as Accounts are. Every other App's Events are ignored.
 *
 * On Settings' `Email changed` it moves the User's memberships to their new
 * email, or ends them (`moveOperationsTeamMember`, ADR 0109, and
 * `movePayrollProviderMember`, ADR 0110), as Changes by System, writing to
 * `members`.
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
  members: MemberWrites,
): Promise<void> {
  if (event.source === settingsSource) {
    // One User may be in both.
    await moveOperationsTeamMember(db, members, event.detail);
    await movePayrollProviderMember(db, members, event.detail);
    return;
  }
  if (event.source === holidaysSource) {
    if (isWorkingWeekEvent(event)) {
      await applyWorkingWeek(db, event.detail.workingWeek);
      return;
    }
    const { country, year, version, holidays } = event.detail;
    await applyCountryYears(db, [{ country, year, version, holidays }]);
    return;
  }
  if (event.source === workerSource) {
    await applyWorker(db, event.detail.worker);
    return;
  }
  if (event.source !== accountSource) return;
  const { id, name, country, archived, version, closures, workedHolidays } =
    event.detail.account;
  await applyToCopy(db, "accountCopies", {
    id,
    name,
    country,
    archived,
    version,
    closures: JSON.stringify(
      (closures ?? []).map(({ date, name }) => ({ date, name: name ?? null })),
    ),
    workedHolidays: JSON.stringify(
      (workedHolidays ?? []).map(({ date }) => date),
    ),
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
