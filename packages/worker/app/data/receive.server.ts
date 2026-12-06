// Worker's side of receiving Events (`@poc/events`): applies Account's
// Events to Worker's read-only Copy of Accounts, then nudges Worker's pages
// (ADR 0016). `WorkerSubscriber`'s handler (`db/subscriber.ts`) calls it, as
// `worker_app`.
import { accountSource, type Event } from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import { bestEffort, type Nudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Applies an Account Event to `account_copies` with `applyToCopy`: a higher
 * `version` wins, so duplicate and out-of-order Events change nothing. All
 * four kinds apply alike, Archived Accounts stay as rows, and it never
 * deletes. Other Apps' Events are ignored.
 *
 * Only when the Copy changed does it send an `account` Nudge on Worker's
 * topic, so a page refetches once its Copy has the change. A failed Nudge is
 * logged and swallowed: retrying the Event would find the Copy up to date.
 */
export async function receive(
  db: Kysely<DB>,
  event: Event,
  nudger: Nudger,
): Promise<void> {
  if (event.source !== accountSource) return;
  const { id, name, country, archived, version } = event.detail.account;
  const changed = await applyToCopy(db, "accountCopies", {
    id,
    name,
    country,
    archived,
    version,
  });
  if (changed)
    await bestEffort(nudger).nudge("worker", { kind: "account", id });
}
