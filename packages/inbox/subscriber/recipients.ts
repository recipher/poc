/**
 * Whom an Event that names nobody is told to, found live by FGA's ListUsers
 * (ADR 0072): Time's about a Worker here, Files' in `files.ts`, and
 * Entities' in `entities.ts`.
 */

import type { RequestApproval } from "@poc/events";
import {
  type ApproverKind,
  approverKinds,
  canApproveAs,
  coveredByHr,
  isApproverKind,
  platform,
  type UserLister,
} from "@poc/fga";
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

/** The Worker, and those who passed an earlier step, whom no role lets pass this one. */
const cannotPass = (
  less: Iterable<string>,
  passedBy: RequestApproval["passedBy"],
) => new Set([...less, ...passedBy.map(({ email }) => subscriberId(email))]);

/** The kinds a step names that this Inbox knows, in order. */
const kindsNamed = (waitsFor: string[]) =>
  approverKinds.filter((kind) => waitsFor.includes(kind));

/** Everyone who may pass a step as one of `kinds`, each once, less `cannot`. */
async function mayPassAs(
  kinds: ApproverKind[],
  workerId: string,
  users: UserLister,
  cannot: Set<string>,
) {
  const holders = await Promise.all(
    kinds.map((kind) =>
      users.usersOf(`worker:${workerId}`, canApproveAs[kind]),
    ),
  );
  return keys(holders.flat(), cannot);
}

/**
 * Whom to remind that a request still waits at its current Approval step (ADR
 * 0126): everyone who may pass it at once, the HR team included where the
 * step names it, less those who passed an earlier step, or every
 * Administrator if that's nobody, one who passed an earlier step included, as
 * they may override this one too. Never the Worker (`less`).
 *
 * `onlyAdministrators` as `stepApproversOf` gives it. Throws whatever FGA
 * throws, so the Event is retried.
 */
export async function everyStepApproverOf(
  workerId: string,
  { waitsFor, passedBy }: RequestApproval,
  users: UserLister,
  less: Iterable<string>,
): Promise<{ approvers: string[]; onlyAdministrators: boolean }> {
  const cannot = cannotPass(less, passedBy);
  const may = await mayPassAs(kindsNamed(waitsFor), workerId, users, cannot);
  if (may.length > 0) return { approvers: may, onlyAdministrators: false };
  return {
    approvers: await administrators(users, new Set(less)),
    onlyAdministrators: waitsFor.every(isApproverKind),
  };
}

/**
 * Whom to tell that a request reached its current Approval step (ADR 0126):
 * those in the Account of the Worker `workerId` who may pass it; if that's
 * nobody, the HR team members, where the step names them; and if that's
 * nobody too, every Administrator. Only ever one of the three.
 *
 * `less`, the Worker, and those who passed an earlier step can't pass this
 * one by a role, so don't count in choosing. An Administrator who passed one
 * may still override this. The `author` can pass it, so counts, and is only
 * then left out: nobody else is told of a step its Author alone may pass.
 *
 * `onlyAdministrators` when nobody else may pass it. It's false when the step
 * names a kind this Inbox doesn't know, and so can't ask about. Throws
 * whatever FGA throws, so the Event is retried.
 */
export async function stepApproversOf(
  workerId: string,
  { waitsFor, passedBy }: RequestApproval,
  users: UserLister,
  { less, author }: { less: Iterable<string>; author: string },
): Promise<{ approvers: string[]; onlyAdministrators: boolean }> {
  const cannot = cannotPass(less, passedBy);
  const named = kindsNamed(waitsFor);
  const inAccount = named.filter((kind) => kind !== "hr_team");
  const hrTeam = named.filter((kind) => kind === "hr_team");
  for (const kinds of [inAccount, hrTeam]) {
    const may = await mayPassAs(kinds, workerId, users, cannot);
    if (may.length > 0) {
      return {
        approvers: may.filter((key) => key !== author),
        onlyAdministrators: false,
      };
    }
  }
  const last = await administrators(users, new Set(less));
  return {
    approvers: last.filter((key) => key !== author),
    onlyAdministrators: waitsFor.every(isApproverKind),
  };
}
