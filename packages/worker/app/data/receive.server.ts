// Worker's side of receiving Events (`@poc/events`): applies Account's
// Events to Worker's read-only Copy of Accounts, then nudges Worker's pages
// (ADR 0016), and moves Workers to a User's new email on Settings' `Email
// changed` (ADR 0031). `WorkerSubscriber`'s handler (`db/subscriber.ts`)
// calls it, as `worker_app`.
import {
  type AccountMember,
  accountSource,
  settingsSource,
  toEmailKey,
} from "@poc/events";
import {
  applyToCopy,
  type Publisher,
  type ReceivedEvent,
} from "@poc/events/server";
import { listCache, type TupleWriter } from "@poc/fga/server";
import { bestEffort, type Nudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { accountOwners } from "./worker-tuples.server.ts";
import { moveWorkerEmail } from "./workers.server.ts";

/**
 * Applies an Account Event to `account_copies` with `applyToCopy`: a higher
 * `version` wins, so duplicate and out-of-order Events change nothing. All
 * four kinds, and `Account announced` (ADR 0045), apply alike, Archived
 * Accounts stay as rows, and it never deletes. Other Apps' Events are
 * ignored.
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
 *
 * On `Email changed` it moves the Workers on the old email to the new one,
 * by System (`moveWorkerEmail`), publishing each `Worker changed` to
 * `publisher` and writing their tuples to `writer`. It nudges nobody for
 * those: `NudgeForwarder` does, from the Events.
 */
export async function receive(
  db: Kysely<DB>,
  event: ReceivedEvent,
  nudger: Nudger,
  publisher: Publisher,
  writer: TupleWriter,
): Promise<void> {
  if (event.source === settingsSource) {
    return moveWorkerEmail(db, publisher, writer, event.detail);
  }
  if (event.source !== accountSource) return;
  const { id, name, country, region, ownerEmail, archived, version } =
    event.detail.account;
  const members = membersOf(event.detail);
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

/**
 * The emails of an Account Event's members before and after, as keys. The
 * members before are the Event's `before`, when its members changed, else
 * those after; an Event announced before Accounts had members names none.
 */
function membersOf(detail: {
  account: { members?: AccountMember[] };
  before?: Record<string, unknown>;
}): string[] {
  const after = detail.account.members ?? [];
  const before = (detail.before?.members as AccountMember[] | undefined) ?? [];
  return [...before, ...after].map(({ email }) => toEmailKey(email));
}
