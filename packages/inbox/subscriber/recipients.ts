/**
 * Whom an Event that names nobody is told to, found live by FGA's ListUsers
 * (ADR 0072): Time's about a Worker here, Files' in `files.ts`, and
 * Entities' in `entities.ts`.
 */

import { coveredByHr, platform, type UserLister } from "@poc/fga";
import { subscriberId } from "@poc/notifications/server";

/**
 * One User's Notification, on the workflow `Workflow` names, from an Event
 * told to whoever FGA finds.
 */
export interface FoundNotification<Workflow extends string> {
  workflow: Workflow;
  /** The recipient: their email, trimmed and lowercased (ADR 0021). */
  to: string;
  subject: string;
  body: string;
  data: { app: string; path: string };
}

/** Every Administrator now, but those in `less`. Throws whatever FGA throws. */
export const administrators = async (
  users: UserLister,
  less = new Set<string>(),
) => keys(await users.usersOf(platform, "administrator"), less);

/** Emails as keys (ADR 0021), each once, less those in `less`. */
export function keys(emails: string[], less: Set<string>) {
  const kept = emails.map(subscriberId).filter((key) => key && !less.has(key));
  return [...new Set(kept)];
}

/**
 * Which Approvers of the Worker `workerId` to tell at this moment, as keys:
 * every `account_approver` on the Worker; if that's nobody, the HR team
 * members who cover the Worker (ADR 0123); and if that's nobody too, every
 * Administrator. Only ever one of the three, each less those in `less`.
 * Throws whatever FGA throws, so the Event is retried.
 */
export async function approversOf(
  workerId: string,
  users: UserLister,
  less: Set<string>,
): Promise<string[]> {
  for (const relation of ["account_approver", coveredByHr]) {
    const approvers = keys(
      await users.usersOf(`worker:${workerId}`, relation),
      less,
    );
    if (approvers.length > 0) return approvers;
  }
  return administrators(users, less);
}
