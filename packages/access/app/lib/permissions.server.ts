/**
 * A User's Permissions, from FGA's tuples (ADR 0033): whether they're an
 * Administrator, and what they Own. And making them one, or removing them,
 * which Access alone writes (ADR 0034). All read with higher consistency,
 * so a change just made shows.
 */

import { FgaUnavailable, platform, userObject } from "@poc/fga";

import type { Permissions } from "./users";
import {
  administrator,
  higher,
  idempotent,
  readAll,
  type TupleClient,
} from "./tuples.server";

/** What FGA's tuples say of a User: their Permissions, but for the asker's. */
export type Held = Omit<Permissions, "canManageAdministrators">;

/** Runs `work` against FGA, its refusal or silence `FgaUnavailable`. */
async function againstFga<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof FgaUnavailable) throw error;
    // Not passed on as `cause`: the SDK's errors hold the request, emails
    // and all.
    throw new FgaUnavailable("FGA refused or didn't answer.");
  }
}

/** The ids of the records of `type` the User with `email` Owns. */
async function owned(client: TupleClient, email: string, type: string) {
  const keys = await readAll(client, {
    user: userObject(email),
    relation: "owner",
    object: `${type}:`,
  });
  return keys.map(({ object }) => object.slice(type.length + 1));
}

/**
 * Whether the User with `email` is an Administrator, and the Workers and
 * Accounts they Own: three Reads at once. Throws `FgaUnavailable` if FGA
 * doesn't answer.
 */
export function readHeld(client: TupleClient, email: string): Promise<Held> {
  return againstFga(async () => {
    const [{ tuples }, workers, accounts] = await Promise.all([
      client.read(administrator(email), higher),
      owned(client, email, "worker"),
      owned(client, email, "account"),
    ]);
    return {
      administrator: tuples.length > 0,
      owns: { workers, accounts },
    };
  });
}

/**
 * Every Administrator's email: each `platform:poc#administrator` tuple's,
 * every page, read with higher consistency, so one just made or removed
 * shows. Lowercased, as FGA holds them. Throws `FgaUnavailable` if FGA
 * doesn't answer.
 */
export function readAdministrators(client: TupleClient): Promise<string[]> {
  return againstFga(async () => {
    const keys = await readAll(client, {
      relation: "administrator",
      object: platform,
    });
    return keys.map(({ user }) => user.slice(userPrefix.length));
  });
}

/** How FGA names a User: `user:<email>`. */
const userPrefix = "user:";

/**
 * Makes the User with `email` an Administrator, or removes them: writes or
 * deletes their tuple, a duplicate or missing one ignored, so either is
 * idempotent. Throws `FgaUnavailable` if FGA refuses.
 */
export function setAdministrator(
  client: TupleClient,
  email: string,
  on: boolean,
): Promise<unknown> {
  const tuple = administrator(email);
  return againstFga(() =>
    client.write(on ? { writes: [tuple] } : { deletes: [tuple] }, idempotent),
  );
}
