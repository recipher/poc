import type { Decision } from "../app/data/approver-time-off.server.ts";
import type { TimeOffData } from "../app/data/time-off.server.ts";
import type { ApproverRoles } from "../app/lib/approval-steps.ts";

type Unasked<Each> = Each extends unknown
  ? Omit<Each, "shown" | "roles"> & { roles?: ApproverRoles }
  : never;

/** A Workforce manager of the Worker, whom the default's one step names. */
export const asWorkforceManager: ApproverRoles = {
  own: false,
  kinds: ["workforce_manager"],
  overrides: false,
};

/**
 * Makes `decision` as an Approver who has just opened the request, so has
 * seen it as it stands, a Workforce manager unless it gives their `roles`:
 * for the seeds and tests, never a page, which sends what it showed.
 */
export async function decideAsShown(
  data: Pick<TimeOffData, "requestsToDecide" | "decideTimeOff">,
  decision: Unasked<Decision>,
  today: string,
) {
  const card = (await data.requestsToDecide(decision.workerId)).find(
    ({ id }) => id === decision.id,
  );
  return data.decideTimeOff(
    { roles: asWorkforceManager, ...decision, shown: card?.shown ?? "" },
    today,
  );
}
