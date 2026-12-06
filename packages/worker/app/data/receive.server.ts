// Worker's side of receiving Events (`@poc/events`): applies Account's
// Events to Worker's read-only Copy of Accounts. `WorkerSubscriber`'s handler
// (`db/subscriber.ts`) calls it, as `worker_app`.
import { accountSource, type Event } from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Applies an Account Event to `account_copies` with `applyToCopy`: a higher
 * `version` wins, so duplicate and out-of-order Events change nothing. All
 * four kinds apply alike, Archived Accounts stay as rows, and it never
 * deletes. Other Apps' Events are ignored.
 */
export async function receive(db: Kysely<DB>, event: Event): Promise<void> {
  if (event.source !== accountSource) return;
  const { id, name, country, archived, version } = event.detail.account;
  await applyToCopy(db, "accountCopies", {
    id,
    name,
    country,
    archived,
    version,
  });
}
