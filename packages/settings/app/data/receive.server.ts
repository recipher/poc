import {
  type BusEvent,
  type EmailChangeRefusalReason,
  type EmailChangeRefusedEvent,
  type EmailChangeRequestedEvent,
  owningAppDetailTypes,
  settingsDetailTypes,
  settingsSource,
  toEmailKey,
} from "@poc/events";
import {
  addToOutbox,
  drainAfterWrite,
  type Publisher,
} from "@poc/events/server";

import type { ManagementUser } from "../lib/management-client.server.ts";
import type { SettingsOutboxEvent } from "../lib/publisher.server.ts";
import {
  type EmailChangeStartDeps,
  startEmailChangeFor,
} from "./email-change.server.ts";

export interface ReceiveDeps extends EmailChangeStartDeps {
  /** Without a publisher, refusals wait in the outbox for the sweep. */
  publisher?: Publisher<SettingsOutboxEvent>;
  emailChangeOffered: (email: string) => boolean;
}

/** Users who have never signed in could never confirm an Email change. */
function hasSignedIn({ logins_count, last_login }: ManagementUser): boolean {
  return (logins_count ?? 0) > 0 || Boolean(last_login);
}

/**
 * Handles `Email change requested` from the Bus (ADR 0042). Trusts the event's
 * source (which already checked FGA), skips recent sign-in, and keys both
 * `emailChanges` and `emailChangeRefusals` on the event's id for idempotency.
 * Drops (rather than refuses) when links are absent or the stage doesn't offer
 * Email change for the Owner, since Worker/Account shouldn't emit there.
 */
export async function receive(
  deps: ReceiveDeps | undefined,
  event: BusEvent,
): Promise<void> {
  if (event.detailType !== owningAppDetailTypes.emailChangeRequested) {
    console.warn(
      `Acknowledged "${event.detailType}" from ${event.source}: Settings keeps nothing of it`,
    );
    return;
  }
  const { id, oldEmail, newEmail, by } = event.detail;
  const drop = (why: string) =>
    console.warn(`Dropped Email change requested ${id}: ${why}`);

  if (!deps) return drop("Settings lacks what starting one needs");
  if (!deps.emailChangeOffered(oldEmail)) {
    return drop("the Email change is off for its Owner on this stage");
  }
  const started = await deps.db
    .selectFrom("emailChanges")
    .select("id")
    .where("id", "=", id)
    .executeTakeFirst();
  if (started) return drop("it was started already");
  const refusedAlready = await deps.db
    .selectFrom("emailChangeRefusals")
    .select("id")
    .where("id", "=", id)
    .executeTakeFirst();
  if (refusedAlready) {
    // Its refusal may still be waiting in the outbox.
    if (deps.publisher) await drainAfterWrite(deps.db, deps.publisher);
    return drop("it was refused already");
  }

  const refuse = (reason: EmailChangeRefusalReason) =>
    refused(deps, event, reason);
  const users = await deps.management.findUsersByEmail(toEmailKey(oldEmail));
  if (users.length === 0) return refuse("noUser");
  if (users.length > 1) return refuse("ambiguous");
  const [user] = users;
  if (!hasSignedIn(user)) return refuse("neverSignedIn");

  const result = await startEmailChangeFor(
    deps,
    { id: user.user_id, email: user.email ?? oldEmail },
    newEmail,
    { id, askedBy: by },
  );
  if (result.ok) return;
  // `own` can't happen: the User has the old email, and Worker and Account
  // ask only for a different one. Refused as malformed if it somehow does.
  return refuse(result.failure === "inUse" ? "inUse" : "malformed");
}

async function refused(
  { db, publisher, now }: ReceiveDeps,
  { detail: { id, record, oldEmail, newEmail, by } }: EmailChangeRequestedEvent,
  reason: EmailChangeRefusalReason,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const kept = await trx
      .insertInto("emailChangeRefusals")
      .values({ id, reason, refusedAt: now() })
      .onConflict((oc) => oc.column("id").doNothing())
      .returning("id")
      .executeTakeFirst();
    if (!kept) return;
    await addToOutbox(trx, {
      source: settingsSource,
      detailType: settingsDetailTypes.emailChangeRefused,
      detail: { id, record, oldEmail, newEmail, by, reason },
    } satisfies EmailChangeRefusedEvent);
  });
  if (publisher) await drainAfterWrite(db, publisher);
}
