import {
  type BusEvent,
  emailChangeRequestDetailTypes,
  toEmailKey,
} from "@poc/events";

import {
  type EmailChangeStartDeps,
  startEmailChangeFor,
} from "./email-change.server.ts";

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
 * A request it can't start (the stage doesn't offer the Email change, no
 * User or more than one has the old email, or the new email is malformed or
 * another User's) is logged and acknowledged, never retried. What Auth0,
 * Novu or the database throw is retried.
 */
export async function receive(
  deps: EmailChangeStartDeps | undefined,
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

  const users = await deps.management.findUsersByEmail(toEmailKey(oldEmail));
  if (users.length === 0) return drop("no User has the old email");
  if (users.length > 1) return drop("more than one User has the old email");
  const [user] = users;

  const result = await startEmailChangeFor(
    deps,
    { id: user.user_id, email: user.email ?? oldEmail },
    newEmail,
    { id, askedBy: by },
  );
  if (!result.ok) return drop(`refused as ${result.failure}`);
}
