import {
  type BusEvent,
  type EmailChangeRefusalReason,
  type EmailChangeRefusedEvent,
  type EmailChangeRequestedEvent,
  emailChangeRequestDetailTypes,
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

/**
 * What `receive` needs: what any start of an Email change needs, and where
 * the outbox is published once a refusal's write commits. Without a
 * publisher, the refusal waits in the outbox for the sweep.
 */
export interface ReceiveDeps extends EmailChangeStartDeps {
  publisher?: Publisher<SettingsOutboxEvent>;
}

/**
 * Whether the User has ever signed in, as Auth0 keeps it: a login count, or
 * failing that a last sign-in. One who never has could never confirm an
 * Email change.
 */
function hasSignedIn({ logins_count, last_login }: ManagementUser): boolean {
  return (logins_count ?? 0) > 0 || Boolean(last_login);
}

/**
 * Applies an Event from the Bus to Settings, as `settings_app`, with what
 * any start of an Email change needs: `undefined` where the stage doesn't
 * offer the Email change (as Settings' own form, `settings.server.ts`'
 * `emailChangeOff`) or lacks the links to start one. Settings'
 * rule names only `Email change requested` (ADR 0042), so anything else is
 * logged and acknowledged.
 *
 * It starts an Email change for the one User with the old email, on behalf
 * of whoever asked, replacing any pending one (`startEmailChangeFor`). It
 * trusts the Event's source, which asked FGA before announcing it, so asks
 * for no recent sign-in and no FGA check.
 *
 * The change is kept under the Event's id, so a duplicate finds it and
 * starts nothing, and a duplicate delivered at the same moment fails on the
 * primary key, sending nothing, and finds it on its retry.
 *
 * A request it can't start is refused: `Email change refused`, under the
 * request's id, goes to Settings' outbox, for the Inbox to tell whoever
 * asked why (ADR 0042). It's refused if no User or more than one has the
 * old email, if that User has never signed in, or if the new email is
 * malformed or another User's. A duplicate refused again announces the
 * same Event, which the Inbox tells under the same id, so Novu ignores it;
 * one still waiting in the outbox isn't added twice.
 *
 * On a stage that doesn't offer the Email change, a request is logged and
 * dropped, never refused: Worker and Account ask for none there, so only a
 * mistake gets here, and no refusal reason would tell the asker what to do.
 * What Auth0, Novu or the database throw is retried.
 */
export async function receive(
  deps: ReceiveDeps | undefined,
  event: BusEvent,
): Promise<void> {
  if (event.detailType !== emailChangeRequestDetailTypes.emailChangeRequested) {
    console.warn(
      `Acknowledged "${event.detailType}" from ${event.source}: Settings keeps nothing of it`,
    );
    return;
  }
  const { id, oldEmail, newEmail, by } = event.detail;
  const drop = (why: string) =>
    console.warn(`Dropped Email change requested ${id}: ${why}`);

  if (!deps) return drop("the Email change is off on this stage");
  const started = await deps.db
    .selectFrom("emailChanges")
    .select("id")
    .where("id", "=", id)
    .executeTakeFirst();
  if (started) return drop("it was started already");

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

/**
 * Writes `Email change refused` for `event` to the outbox, unless it's
 * waiting there already, and publishes what's there once it commits.
 */
async function refused(
  { db, publisher }: ReceiveDeps,
  { detail: { id, record, oldEmail, newEmail, by } }: EmailChangeRequestedEvent,
  reason: EmailChangeRefusalReason,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const waiting = await trx
      .selectFrom("outbox")
      .select("id")
      .where("id", "=", id)
      .executeTakeFirst();
    if (waiting) return;
    await addToOutbox(trx, {
      source: settingsSource,
      detailType: settingsDetailTypes.emailChangeRefused,
      detail: { id, record, oldEmail, newEmail, by, reason },
    } satisfies EmailChangeRefusedEvent);
  });
  if (publisher) await drainAfterWrite(db, publisher);
}
