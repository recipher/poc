// Home's side of receiving Events (`@poc/events`): applies Worker's and
// Account's Events to Home's read-only Copies of Workers and Accounts, then
// nudges Home's pages (ADR 0016). `HomeSubscriber`'s handler
// (`db/subscriber.ts`) calls it, as `home_app`.
import { accountSource, type Event, workerSource } from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import type { NudgeKind } from "@poc/nudge";
import { bestEffort, type Nudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/** The Copy each owner's Events apply to, and the kind of Nudge it sends. */
const copies = {
  [workerSource]: { table: "workerCopies", kind: "worker" },
  [accountSource]: { table: "accountCopies", kind: "account" },
} as const satisfies Record<string, { table: keyof DB; kind: NudgeKind }>;

/**
 * Applies a Worker Event to `worker_copies` and an Account Event to
 * `account_copies` with `applyToCopy`: a higher `version` wins, so duplicate
 * and out-of-order Events change nothing. All four kinds apply alike,
 * Archived records stay as rows, and it never deletes.
 *
 * Only when a Copy changed does it send a `worker` or `account` Nudge on
 * Home's topic, so a page refetches once its Copy has the change. A failed
 * Nudge is logged and swallowed: retrying the Event would find the Copy up
 * to date.
 */
export async function receive(
  db: Kysely<DB>,
  event: Event,
  nudger: Nudger,
): Promise<void> {
  const { id, status, archived, version } =
    event.source === workerSource ? event.detail.worker : event.detail.account;
  const { table, kind } = copies[event.source];
  const changed = await applyToCopy(db, table, {
    id,
    status,
    archived,
    version,
  });
  if (changed) await bestEffort(nudger).nudge("home", { kind, id });
}
