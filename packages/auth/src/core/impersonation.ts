/**
 * Impersonation (ADR 0015): an Administrator acting as another User within
 * their own Session, in local development. The record of running
 * Impersonations, keyed by Auth0's `sid` as the sign-out record is, and the
 * lookup of the Users that may be impersonated, each with its adapter.
 */
import {
  DeleteItemCommand,
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
} from "@aws-sdk/client-dynamodb";

import { impersonationRecordTtlSeconds } from "./lifetimes";
import type { User } from "./user";

/**
 * The running Impersonations, by the Session's `sid`, each with the
 * Impersonated User as they were when it started. Each method rejects when
 * the record can't be reached, so callers fail closed.
 */
export type ImpersonationRecord = {
  /** The Impersonated User of the Session with this `sid`, if any. */
  read(sid: string): Promise<User | undefined>;
  /** Starts an Impersonation of `user` in the Session with this `sid`. */
  start(sid: string, user: User): Promise<void>;
  /** Ends the Impersonation in the Session with this `sid`, if any. */
  end(sid: string): Promise<void>;
};

/** A User in the dev tenant, as the lookup finds them. */
export type TenantUser = User & { blocked: boolean };

/** Looks Users up in the dev tenant. Rejects when it can't. */
export type UserLookup = {
  /** For each email, in order, the User with it, if there is one. */
  byEmail(
    emails: string[],
  ): Promise<{ email: string; user: TenantUser | undefined }[]>;
};

/** A listed User, as the "Sign in as…" dialog shows them. */
export type ImpersonationCandidate =
  | { email: string; name: string; choosable: true }
  | {
      email: string;
      choosable: false;
      /** Why not: no User has the email, they're blocked, or it's your own. */
      reason: "not in the dev tenant" | "blocked" | "that's you";
    };

/**
 * Whether each listed User can be impersonated by `impersonator` and, if
 * not, why: no User has that email, it's the Impersonator's own, or they're
 * blocked (so couldn't sign in). The one place that decides it, for the list
 * and for starting one.
 */
export function candidates(
  found: { email: string; user: TenantUser | undefined }[],
  impersonator: User,
): ImpersonationCandidate[] {
  return found.map(({ email, user }): ImpersonationCandidate => {
    if (!user) {
      return { email, choosable: false, reason: "not in the dev tenant" };
    }
    if (user.id === impersonator.id) {
      return { email, choosable: false, reason: "that's you" };
    }
    if (user.blocked) return { email, choosable: false, reason: "blocked" };
    return { email, name: user.name, choosable: true };
  });
}

/** The role whose Users may start an Impersonation. */
export const impersonatorRole = "administrator";

/**
 * The email addresses that may be impersonated: `POC_IMPERSONATE`, comma
 * separated, honoured only on a dev server, as `POC_ISOLATED` is. Undefined
 * when there are none, which leaves Impersonation off. A package passes its
 * runtime in (`currentRuntime()` from `@poc/frame/isolation.server`).
 */
export function impersonatable({
  env,
  dev,
}: {
  env: Record<string, string | undefined>;
  dev: boolean;
}): string[] | undefined {
  if (!dev) return undefined;
  const emails = (env.POC_IMPERSONATE ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  return emails.length > 0 ? emails : undefined;
}

// One client per process, as the sign-out record's.
let dynamo: DynamoDBClient | undefined;

/**
 * The Impersonation record in the linked DynamoDB table,
 * `Resource.ImpersonationRecord`. Items are `{ sid, user, expiresAt }`,
 * `user` as JSON and `expiresAt` in epoch seconds, the table's TTL.
 */
export function dynamoImpersonationRecord(table: {
  name: string;
}): ImpersonationRecord {
  dynamo ??= new DynamoDBClient({ maxAttempts: 2 });
  const client = dynamo;
  const TableName = table.name;
  return {
    async read(sid) {
      const { Item } = await client.send(
        new GetItemCommand({
          TableName,
          Key: { sid: { S: sid } },
          // An Impersonation started or ended moments ago must be seen.
          ConsistentRead: true,
        }),
      );
      const user = Item?.user?.S;
      return user ? (JSON.parse(user) as User) : undefined;
    },
    async start(sid, user) {
      const now = Math.floor(Date.now() / 1000);
      await client.send(
        new PutItemCommand({
          TableName,
          Item: {
            sid: { S: sid },
            user: { S: JSON.stringify(user) },
            expiresAt: { N: String(now + impersonationRecordTtlSeconds) },
          },
        }),
      );
    },
    async end(sid) {
      await client.send(
        new DeleteItemCommand({ TableName, Key: { sid: { S: sid } } }),
      );
    },
  };
}

/** The `ImpersonationLookup` link: the tenant's canonical domain, and the client. */
export type LookupLink = {
  domain: string;
  clientId: string;
  clientSecret: string;
};

/**
 * The User lookup through Auth0's Management API, as the read-only
 * `ImpersonationLookup` client (`read:users`, `read:roles`), over plain
 * `fetch`. It gets a token for each lookup: it runs only when the "Sign in
 * as…" dialog opens or an Impersonation starts.
 */
export function managementUserLookup(link: LookupLink): UserLookup {
  const base = `https://${link.domain}`;

  async function json<T>(response: Response): Promise<T> {
    if (!response.ok) {
      throw new Error(
        `Auth0's Management API answered ${response.status} ${response.statusText}`,
      );
    }
    return (await response.json()) as T;
  }

  return {
    async byEmail(emails) {
      const { access_token } = await json<{ access_token: string }>(
        await fetch(`${base}/oauth/token`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            grant_type: "client_credentials",
            client_id: link.clientId,
            client_secret: link.clientSecret,
            audience: `${base}/api/v2/`,
          }),
        }),
      );
      const get = <T>(path: string) =>
        fetch(`${base}/api/v2/${path}`, {
          headers: { Authorization: `Bearer ${access_token}` },
        }).then((response) => json<T>(response));

      return Promise.all(
        emails.map(async (email) => {
          const [found] = await get<
            {
              user_id: string;
              name?: string;
              email?: string;
              blocked?: boolean;
            }[]
          >(`users-by-email?${new URLSearchParams({ email })}`);
          if (!found) return { email, user: undefined };
          const roles = await get<{ name: string }[]>(
            `users/${encodeURIComponent(found.user_id)}/roles`,
          );
          return {
            email,
            user: {
              id: found.user_id,
              name: found.name ?? email,
              email: found.email ?? email,
              roles: roles.map((role) => role.name),
              blocked: found.blocked === true,
            },
          };
        }),
      );
    },
  };
}
