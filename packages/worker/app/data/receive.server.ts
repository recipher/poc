// Worker's side of receiving Events (`@poc/events`): applies Account's
// Events to Worker's read-only Copy of Accounts. `WorkerSubscriber`'s handler
// (`db/subscriber.ts`) calls it, as `worker_app`.
import { accountSource, type Event } from "@poc/events";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Applies an Account Event to `account_copies`: adds an Account it hasn't
 * seen (so `changed` before `added` works), and updates one only when the
 * Event's `version` is higher than the Copy's, so duplicate and out-of-order
 * Events change nothing. All four kinds apply alike, Archived Accounts stay
 * as rows, and it never deletes. Other Apps' Events are ignored.
 */
export async function receive(db: Kysely<DB>, event: Event): Promise<void> {
  if (event.source !== accountSource) return;
  const { id, name, country, archived, version } = event.detail.account;
  await db
    .insertInto("accountCopies")
    .values({ id, name, country, archived, version })
    .onConflict((oc) =>
      oc
        .column("id")
        .doUpdateSet((eb) => ({
          name: eb.ref("excluded.name"),
          country: eb.ref("excluded.country"),
          archived: eb.ref("excluded.archived"),
          version: eb.ref("excluded.version"),
        }))
        .where("accountCopies.version", "<", (eb) =>
          eb.ref("excluded.version"),
        ),
    )
    .execute();
}
