import { refuse } from "@poc/tools";

import type { TimeToolContext } from "./context.server.ts";

export const noWorkerOfTheirOwn = () =>
  refuse(
    "The User has no Worker of their own, so Time holds no Time off, Balances or Working days for them. Tell them so.",
  );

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
