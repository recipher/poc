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
  management: () => ManagementLink;
  tenant: () => OwnerTenant;
}

interface Owner {
  email: string;
  name?: string;
}

interface Clients {
  management: ManagementClient;
  authentication: AuthenticationClient;
}

export function ownersHandler(
  options: OwnersHandlerOptions,
): (envelope: EventBridgeEnvelope) => Promise<void> {
  return eventHandler({ receive: ownersReceiver(options) });
}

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
