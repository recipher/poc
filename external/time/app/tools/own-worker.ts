import { refuse } from "@poc/tools";

import type { TimeToolContext } from "./context.server.ts";

/** What a `my_` Tool answers a User who has no My time off. */
export const noWorkerOfTheirOwn = () =>
  refuse(
    "The User has no Worker of their own, so Time holds no Time off, Balances or Working days for them. Tell them so.",
  );

/**
 * The User's own Worker, the one My time off is theirs for
 * (`ownedWorkers`), with their Effective Policy; or the refusal, for a
 * User who owns none: the `my_` Tools' section isn't theirs.
 */
export async function ownWorkerOf({
  time,
  timeOff,
  asker,
  user,
}: TimeToolContext) {
  const [workerId] = await time.ownedWorkers(asker, user.email);
  const found =
    workerId === undefined ? undefined : await timeOff.workerPolicy(workerId);
  return found ?? noWorkerOfTheirOwn();
}
