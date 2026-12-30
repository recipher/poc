import type { Decision } from "../app/data/approver-time-off.server.ts";
import type { TimeOffData } from "../app/data/time-off.server.ts";

type Unshown<Each> = Each extends unknown ? Omit<Each, "shown"> : never;

/**
 * Makes `decision` as an Approver who has just opened the request, so has
 * seen it as it stands: for the seeds and tests, never a page, which sends
 * what it showed.
 */
export async function decideAsShown(
  data: Pick<TimeOffData, "requestsToDecide" | "decideTimeOff">,
  decision: Unshown<Decision>,
  today: string,
) {
  const card = (await data.requestsToDecide(decision.workerId)).find(
    ({ id }) => id === decision.id,
  );
  return data.decideTimeOff({ ...decision, shown: card?.shown ?? "" }, today);
}
