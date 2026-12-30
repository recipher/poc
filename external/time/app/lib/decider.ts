import type { Asker, AskOptions } from "@poc/fga";
import { approverKinds, canApproveAs } from "@poc/fga/approvers";

import type { ApproverRoles } from "./approval-steps";

export type Decider = "decide" | "own" | "neither";

export async function timeAccessOf(asker: Asker, workerId: string) {
  const [manages, decides] = await Promise.all([
    asker.check(`worker:${workerId}`, "can_manage_time"),
    asker.check(`worker:${workerId}`, "can_decide_time"),
  ]);
  return { manages, decides };
}

/**
 * What the User `asker` asks for is to the Worker with `workerId`, for the
 * Approval steps of the Worker's requests (ADR 0126), from one BatchCheck:
 * whether they may pass one is `passingOf`'s to say. A decision asks afresh
 * (`mutation`).
 */
export async function approverRolesOf(
  asker: Asker,
  workerId: string,
  options?: AskOptions,
): Promise<ApproverRoles> {
  const may = await asker.can(
    `worker:${workerId}`,
    ["owner", "can_override_approval", ...Object.values(canApproveAs)] as const,
    options,
  );
  return {
    own: may.owner,
    kinds: approverKinds.filter((kind) => may[canApproveAs[kind]]),
    overrides: may.can_override_approval,
  };
}

/**
 * Whether the User `asker` asks for owns the Worker with `workerId`, asked
 * afresh, with `HIGHER_CONSISTENCY` (ADR 0036), as everything that writes
 * a Worker's own Time off asks first: nobody acts on My time off for
 * someone else.
 */
export const ownsWorker = (asker: Asker, workerId: string) =>
  asker.check(`worker:${workerId}`, "owner", { mutation: true });

/**
 * Which of the Workers `workerIds` the User `asker` asks for owns, from one
 * BatchCheck, whatever email Time's Copy holds for them: at most 50 Workers.
 * It finds a Worker of theirs the Copy doesn't say is theirs, as just after
 * their Owner changed, which `ownedWorkers` can't.
 */
export async function ownedAmong(asker: Asker, workerIds: readonly string[]) {
  if (workerIds.length === 0) return [];
  const owns = await asker.checkEach(
    workerIds.map((id) => ({ object: `worker:${id}`, relation: "owner" })),
  );
  return workerIds.filter((_, index) => owns[index]);
}

/**
 * Who decides a Worker's time, for a User FGA says `decides` it or not:
 * never the User for a Worker of their `own`, whatever FGA answers
 * (ADR 0071).
 */
export const deciderOf = (
  { decides }: { decides: boolean },
  own: boolean,
): Decider => (own ? "own" : decides ? "decide" : "neither");
