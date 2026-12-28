/**
 * Whom an Event that names nobody is told to, found live by FGA's ListUsers
 * (ADR 0072): Time's about a Worker here, Files' in `files.ts`, and
 * Entities' in `entities.ts`.
 */

import { platform, type UserLister } from "@poc/fga";
import { subscriberId } from "@poc/notifications/server";

/** Emails as keys (ADR 0021), each once, less those in `less`. */
export function keys(emails: string[], less: Set<string>) {
  const kept = emails.map(subscriberId).filter((key) => key && !less.has(key));
  return [...new Set(kept)];
}

/**
 * The Approvers of the Worker `workerId` at this moment, as keys: every
 * `account_approver` on the Worker, or, if that's nobody, every
 * Administrator instead, never both, each less those in `less`. Throws
 * whatever FGA throws, so the Event is retried.
 */
export async function approversOf(
  workerId: string,
  users: UserLister,
  less: Set<string>,
): Promise<string[]> {
  const approvers = keys(
    await users.usersOf(`worker:${workerId}`, "account_approver"),
    less,
  );
  if (approvers.length > 0) return approvers;
  return keys(await users.usersOf(platform, "administrator"), less);
}
