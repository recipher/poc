import { type ApproverKind, canApproveAs } from "./approvers.ts";
import type { UserLister } from "./users.ts";

const key = (email: string) => email.trim().toLowerCase();

/**
 * The emails, trimmed and lowercased, of everyone who may pass an Approval
 * step of the Worker `workerId`'s request as one of `kinds`, each once, less
 * those in `less`: whoever passed an earlier step, as nobody passes two by a
 * role (ADR 0126). The Inbox tells them, and Time says when there are none,
 * so both ask here. Throws `FgaUnavailable` when FGA doesn't answer.
 */
export async function mayPassAs(
  users: UserLister,
  workerId: string,
  kinds: readonly ApproverKind[],
  less: Iterable<string>,
): Promise<string[]> {
  const cannot = new Set([...less].map(key));
  const holders = await Promise.all(
    kinds.map((kind) =>
      users.usersOf(`worker:${workerId}`, canApproveAs[kind]),
    ),
  );
  const may = new Set(holders.flat().map(key));
  return [...may].filter((email) => email && !cannot.has(email));
}
