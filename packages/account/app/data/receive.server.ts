// Account's side of receiving Events (`@poc/events`): applies Worker's Events
// to Account's read-only Copy of Workers. `AccountSubscriber`'s handler
// (`db/subscriber.ts`) calls it, as `account_app`.
import { type Event, workerSource } from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Applies a Worker Event to `worker_copies` with `applyToCopy`: a higher
 * `version` wins, so duplicate and out-of-order Events change nothing. All
 * four kinds apply alike, Archived Workers stay as rows, a Worker who moves
 * takes their new `accountId` with them, and it never deletes. Account's own
 * Events are ignored.
 */
export async function receive(db: Kysely<DB>, event: Event): Promise<void> {
  if (event.source !== workerSource) return;
  const { id, name, role, status, country, accountId, archived, version } =
    event.detail.worker;
  await applyToCopy(db, "workerCopies", {
    id,
    name,
    role,
    status,
    country,
    accountId,
    archived,
    version,
  });
}
