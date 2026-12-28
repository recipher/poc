/**
 * How Access makes each record's Owner a User (ADR 0017), and each Account
 * member (ADR 0062), Operations team member (ADR 0109) and Payroll provider
 * member (ADR 0110) too: `AccessSubscriber` receives Worker's, Account's and
 * Entities' Events and, on each `added` and `changed`, finds each one's User by email,
 * creating one if there's none.
 * It never changes a User it didn't create, and keeps no state of its own,
 * so duplicate and out-of-order Events are harmless.
 */

import { eventHandler, type EventBridgeEnvelope } from "@poc/events/server";
import type { BusEvent } from "@poc/events";

import {
  authenticationClient,
  type AuthenticationClient,
} from "./authentication-client.server.ts";
import {
  managementClient,
  ManagementError,
  type ManagementClient,
  type ManagementLink,
  type ManagementUser,
  type NewUser,
} from "./management-client.server.ts";

/**
 * Which Auth0 tenant the stage signs in with, decided in `infra/` with
 * Impersonation's rule: `qa` has its own, and every other stage with Auth0
 * shares the dev tenant, whose new Owners get `defaultPassword` (the
 * `OwnerDefaultPassword` secret), already verified. On `qa`, a new Owner
 * gets a random password and Auth0's Change Password email instead,
 * requested as `clientId`, Access's sign-in client, which is enabled on the
 * database connection.
 */
export type OwnerTenant =
  { kind: "dev"; defaultPassword: string } | { kind: "qa"; clientId: string };

export interface OwnersHandlerOptions {
  /** The `AccessManagement` link, read when the first Event arrives. */
  management: () => ManagementLink;
  /** The stage's tenant, read when the first Event arrives. */
  tenant: () => OwnerTenant;
}

/**
 * An Owner, or a member of an Account, Operations team or Payroll provider,
 * to upsert: their email, and the name to create
 * them with.
 */
interface Owner {
  email: string;
  name?: string;
}

/** The clients Access calls Auth0 with. */
interface Clients {
  management: ManagementClient;
  authentication: AuthenticationClient;
}

/**
 * `AccessSubscriber`'s Lambda handler: validates the EventBridge envelope
 * and upserts the Owner or members of each record `added` or `changed`.
 * What it throws (Auth0 rate-limiting, or failing) is retried, then lands in
 * `AccessFailedEvents`.
 */
export function ownersHandler(
  options: OwnersHandlerOptions,
): (envelope: EventBridgeEnvelope) => Promise<void> {
  return eventHandler({ receive: ownersReceiver(options) });
}

/**
 * What {@link ownersHandler} does with each Event, once validated: upserts
 * the Owner or members of a record `added` or `changed`, and ignores the
 * rest, for a handler that does more.
 */
export function ownersReceiver({
  management,
  tenant,
}: OwnersHandlerOptions): (event: BusEvent) => Promise<void> {
  // One pair of clients per container, so the token is kept between Events.
  let clients: Clients | undefined;

  return async (event) => {
    const owners = ownersOf(event);
    if (owners.length === 0) return;
    clients ??= clientsFor(management());
    const policy = ownerPolicy(tenant(), clients);
    // One at a time, as the Management API's rate limits want. A failure
    // throws, and the retry finds those already made.
    for (const owner of owners) {
      await upsertOwner(clients.management, owner, policy);
    }
  };
}

function clientsFor(link: ManagementLink): Clients {
  return {
    management: managementClient(link),
    authentication: authenticationClient(link),
  };
}

/**
 * Whose Users an Event may need: a Worker's own Owner, an Account's Owner
 * and its members, or an Operations team's or Payroll provider's members, as
 * the change left them, on `added` and `changed`.
 * None for `archived` and `restored`, which can't change who they are, and
 * for Events Access doesn't need. Someone who was a member only before the
 * change needs no User made now.
 */
function ownersOf(event: BusEvent): Owner[] {
  if (
    event.detailType === "Worker added" ||
    event.detailType === "Worker changed"
  ) {
    const { email, name } = event.detail.worker;
    return [{ email, name }];
  }
  if (
    event.detailType === "Account added" ||
    event.detailType === "Account changed"
  ) {
    // No names: Auth0 uses the email. The Owner email is missing from an
    // Account one deploy behind, and null for one written before it had
    // one. Members are missing from an Event from before Accounts had them.
    const { ownerEmail, members = [] } = event.detail.account;
    return [
      ...(ownerEmail ? [{ email: ownerEmail }] : []),
      ...members.map(({ email }) => ({ email })),
    ];
  }
  // Members are missing from an Entities one deploy behind.
  if (
    event.detailType === "Operations team added" ||
    event.detailType === "Operations team changed"
  ) {
    const { members = [] } = event.detail.operationsTeam;
    return members.map(({ email }) => ({ email }));
  }
  if (
    event.detailType === "Payroll provider added" ||
    event.detailType === "Payroll provider changed"
  ) {
    const { members = [] } = event.detail.payrollProvider;
    return members.map(({ email }) => ({ email }));
  }
  return [];
}

/**
 * What a tenant does for its new Owners: what each one's User is created
 * with, and what's left to do for a User with an Owner's email, found or
 * just created.
 */
interface OwnerPolicy {
  create: Omit<NewUser, "email" | "name">;
  finish?: (user: ManagementUser) => Promise<void>;
}

/**
 * The `app_metadata` key marking a `qa` Owner's User from their creation
 * until their Change Password email has been requested, so an Event retried
 * after the email failed still sends it, and a User who was never a new
 * Owner gets none.
 */
const passwordEmailPending = "owner_password_email_pending";

/**
 * Each tenant's {@link OwnerPolicy}. On the dev tenant, a new Owner is
 * verified, with its default password, and that's all. On `qa`, they're
 * unverified, with a random password, and marked until Auth0's Change
 * Password email, to set their own, has been requested. A failure between
 * the email and clearing the mark sends a second email on the retry.
 */
function ownerPolicy(tenant: OwnerTenant, clients: Clients): OwnerPolicy {
  switch (tenant.kind) {
    case "dev":
      return {
        create: { password: tenant.defaultPassword, emailVerified: true },
      };
    case "qa":
      return {
        create: { appMetadata: { [passwordEmailPending]: true } },
        finish: async (user) => {
          if (user.app_metadata?.[passwordEmailPending] !== true) return;
          await clients.authentication.sendPasswordEmail(
            user.email!,
            tenant.clientId,
          );
          await clients.management.updateAppMetadata(user.user_id, {
            [passwordEmailPending]: null,
          });
        },
      };
  }
}

/**
 * Makes sure `owner` is a User, as `policy` says: creates one if no User has
 * their email, then finishes every User with it. A 409 on create, from a
 * concurrent duplicate Event, means they exist, and the Event that created
 * them finishes them. Any other refusal throws, so the Event is retried,
 * finding any User it made and finishing them then.
 */
async function upsertOwner(
  client: ManagementClient,
  owner: Owner,
  policy: OwnerPolicy,
) {
  let users = await client.findUsersByEmail(owner.email);
  if (users.length === 0) {
    try {
      users = [await client.createUser({ ...owner, ...policy.create })];
    } catch (error) {
      if (error instanceof ManagementError && error.status === 409) return;
      throw error;
    }
  }
  for (const user of users) await policy.finish?.(user);
}
