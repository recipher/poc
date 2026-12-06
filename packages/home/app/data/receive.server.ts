// Home's side of receiving Events (`@poc/events`): applies Worker's and
// Account's Events to Home's read-only Copies of Workers and Accounts.
// `HomeSubscriber`'s handler (`db/subscriber.ts`) calls it, as `home_app`.
import { accountSource, type Event, workerSource } from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/** The Copy each owning App's Events apply to. */
const copies = {
  [workerSource]: "workerCopies",
  [accountSource]: "accountCopies",
} as const;

/**
 * Applies a Worker Event to `worker_copies` and an Account Event to
 * `account_copies` with `applyToCopy`: a higher `version` wins, so duplicate
 * and out-of-order Events change nothing. All four kinds apply alike,
 * Archived records stay as rows, and it never deletes.
 */
export async function receive(db: Kysely<DB>, event: Event): Promise<void> {
  const { id, status, archived, version } =
    event.source === workerSource ? event.detail.worker : event.detail.account;
  await applyToCopy(db, copies[event.source], {
    id,
    status,
    archived,
    version,
  });
}
