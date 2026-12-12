// Worker's side of receiving Account's Events: applies them to Worker's
// read-only Copy of Accounts, then nudges Worker's pages (ADR 0016).
// `receive` (`receive.server.ts`) hands it Account's Events.
import {
  type AccountAnnouncedEvent,
  type AccountEvent,
  accountMemberEmails,
  toEmailKey,
} from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import { bestEffort, type Nudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { accountOwners } from "./worker-tuples.server.ts";

/**
 * Applies an Account Event to `account_copies` with `applyToCopy`: a higher
 * `version` wins, so duplicate and out-of-order Events change nothing. All
 * four kinds, and `Account announced` (ADR 0045), apply alike, Archived
 * Accounts stay as rows, and it never deletes.
 *
 * When the Copy changes, in the same transaction, it clears the cached
 * Worker lists of the Account's Owners before and after (ADR 0035), as an
 * Owner change moves the Account's Workers from one list to the other, and
 * of its Account members before and after, as a Workforce manager sees its
 * Workers too (ADR 0062).
 *
 * Only when the Copy changed does it send an `account` Nudge on Worker's
 * topic, so a page refetches once its Copy has the change. A failed Nudge is
 * logged and swallowed: retrying the Event would find the Copy up to date.
 */
export async function receiveAccount(
  db: Kysely<DB>,
  event: AccountEvent | AccountAnnouncedEvent,
  nudger: Nudger,
): Promise<void> {
  const { id, name, country, region, ownerEmail, archived, version } =
    event.detail.account;
  const members = accountMemberEmails(event.detail);
  const changed = await db.transaction().execute(async (trx) => {
    const [before] = await accountOwners(trx, [id]);
    const applied = await applyToCopy<DB, "accountCopies">(
      trx,
      "accountCopies",
      {
        id,
        name,
        country,
        // None from a publisher before Accounts had a Region.
        region: region ?? null,
        ownerEmail: ownerEmail ?? null,
        // Kept as they were from an Event that carries none, such as one
        // announced before Accounts had members.
        ...(event.detail.account.members && {
          memberEmails: event.detail.account.members.map(({ email }) =>
            toEmailKey(email),
          ),
        }),
        archived,
        version,
      },
    );
    if (applied) {
      const after = ownerEmail ? toEmailKey(ownerEmail) : undefined;
      await listCache<DB>(trx).clear(
        [...new Set([before, after, ...members])].filter(
          (email) => email !== undefined,
        ),
      );
    }
    return applied;
  });
  if (changed)
    await bestEffort(nudger).nudge("worker", { kind: "account", id });
}
