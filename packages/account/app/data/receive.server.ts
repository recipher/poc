// Account's side of receiving Events (`@poc/events`): applies Worker's Events
// to Account's read-only Copy of Workers, then nudges Account's pages (ADR
// 0016). `AccountSubscriber`'s handler (`db/subscriber.ts`) calls it, as
// `account_app`.
import { type Event, workerSource } from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import { bestEffort, type Nudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Applies a Worker Event to `worker_copies` with `applyToCopy`: a higher
 * `version` wins, so duplicate and out-of-order Events change nothing. All
 * four kinds apply alike, Archived Workers stay as rows, a Worker who moves
 * takes their new `accountId` with them, and it never deletes. Account's own
 * Events are ignored.
 *
 * Only when the Copy changed does it send a `worker` Nudge on Account's
 * topic, so a page refetches once its Copy has the change. A failed Nudge is
 * logged and swallowed: retrying the Event would find the Copy up to date.
 */
export async function receive(
  db: Kysely<DB>,
  event: Event,
  nudger: Nudger,
): Promise<void> {
  if (event.source !== workerSource) return;
  const { id, name, role, status, country, accountId, archived, version } =
    event.detail.worker;
  const changed = await applyToCopy(db, "workerCopies", {
    id,
    name,
    role,
    status,
    country,
    accountId,
    archived,
    version,
  });
  if (changed)
    await bestEffort(nudger).nudge("account", { kind: "worker", id });
}
