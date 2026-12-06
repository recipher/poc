/**
 * How Access makes each record's Owner a User (ADR 0017): `AccessSubscriber`
 * receives Worker's and Account's Events and, on each `added` and
 * `changed`, finds the Owner's User by email, creating one if there's none.
 * It never changes an existing User, and keeps no state, so duplicate and
 * out-of-order Events are harmless.
 */

import { eventHandler, type EventBridgeEnvelope } from "@poc/events/server";
import type { Event } from "@poc/events";

import {
  managementClient,
  ManagementError,
  type ManagementClient,
  type ManagementLink,
} from "./management-client.server";

/**
 * Which Auth0 tenant the stage signs in with, decided in `infra/` with
 * Impersonation's rule: `qa` has its own, and every other stage with Auth0
 * shares the dev tenant, whose new Owners get `defaultPassword` (the
 * `OwnerDefaultPassword` secret), already verified. On `qa`, a new Owner
 * gets a random password and Auth0's Change Password email instead,
 * requested as `clientId`, a client enabled on the database connection.
 */
export type OwnerTenant =
  { kind: "dev"; defaultPassword: string } | { kind: "qa"; clientId: string };

export interface OwnersHandlerOptions {
  /** The `AccessManagement` link, read when the first Event arrives. */
  management: () => ManagementLink;
  /** The stage's tenant, read when the first Event arrives. */
  tenant: () => OwnerTenant;
}

/** An Owner to upsert: their email, and the name to create them with. */
interface Owner {
  email: string;
  name?: string;
}

/**
 * `AccessSubscriber`'s Lambda handler: validates the EventBridge envelope
 * and upserts the Owner of each Worker or Account `added` or `changed`.
 * What it throws (Auth0 rate-limiting, or failing) is retried, then lands in
 * `AccessFailedEvents`.
 */
export function ownersHandler({
  management,
  tenant,
}: OwnersHandlerOptions): (envelope: EventBridgeEnvelope) => Promise<void> {
  // One client per container, so its token is kept between Events.
  let client: ManagementClient | undefined;

  return eventHandler({
    receive: async (event) => {
      const owner = ownerOf(event);
      if (!owner) return;
      client ??= managementClient(management());
      await upsertOwner(client, owner, tenant());
    },
  });
}

/**
 * The Owner whose User an Event may need: a Worker's own, or an Account's,
 * on `added` and `changed`. Undefined for `archived` and `restored`, which
 * can't change an Owner, for an Account Event with no Owner email, and for
 * Events Access doesn't need.
 */
function ownerOf(event: Event): Owner | undefined {
  if (
    event.detailType === "Worker added" ||
    event.detailType === "Worker changed"
  ) {
    const { email, name } = event.detail.worker;
    return { email, name };
  }
  if (
    event.detailType === "Account added" ||
    event.detailType === "Account changed"
  ) {
    // No name: Auth0 uses the email. Missing from an Account one deploy
    // behind, and null for one written before it had an Owner email.
    const { ownerEmail } = event.detail.account;
    return ownerEmail ? { email: ownerEmail } : undefined;
  }
  return undefined;
}

/**
 * Makes sure `owner` is a User: does nothing if any User has their email,
 * otherwise creates one. On the dev tenant they're verified, with its
 * default password; on `qa` they're unverified, with a random password,
 * and then sent Auth0's Change Password email to set their own. A 409 on
 * create, from a concurrent duplicate Event, means they exist, and the
 * Event that created them sends any email. Any other refusal throws.
 */
async function upsertOwner(
  client: ManagementClient,
  owner: Owner,
  tenant: OwnerTenant,
) {
  const found = await client.findUsersByEmail(owner.email);
  if (found.length > 0) return;
  try {
    await client.createUser(
      tenant.kind === "dev"
        ? { ...owner, password: tenant.defaultPassword, emailVerified: true }
        : owner,
    );
  } catch (error) {
    if (error instanceof ManagementError && error.status === 409) return;
    throw error;
  }
  if (tenant.kind === "qa") {
    await client.sendPasswordEmail(owner.email, tenant.clientId);
  }
}
