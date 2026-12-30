import { askFga } from "@poc/fga/react-router.server";
import { data, type RouterContextProvider } from "react-router";
import { z } from "zod";

import { approverRolesOf } from "../lib/decider";
import type { TimeOffFormResult } from "../lib/time-off-forms";
import { todayContext } from "../lib/today.server";
import { undecidedText } from "./time-off-refusals.server";
import { timeOffDataContext } from "./time-off.server";
import { timeDataContext } from "./workers.server";

/** What Team's list sends of each request ticked. */
const ticked = z
  .array(
    z.object({
      id: z.string(),
      workerId: z.string(),
      shown: z.string(),
      occasionVersion: z.number().optional(),
    }),
  )
  .min(1);

function requestsIn(form: FormData) {
  try {
    const read = ticked.safeParse(JSON.parse(String(form.get("requests"))));
    if (read.success) return read.data;
  } catch {
    // Not JSON: refused as the rest are.
  }
  throw data(null, { status: 400 });
}

/**
 * Approves several requests at once, each of any Worker, as Team's list sends
 * them: each its own decision, on what it was shown as (`shown`, and its
 * Occasion's version), the rest approved when one can't be. What the User is
 * to each Worker is asked afresh, with `HIGHER_CONSISTENCY`, and a step that
 * doesn't name them is never overridden (ADR 0126). Says which weren't
 * approved, and of a Worker they're no approver of no more than that.
 */
export async function approveRequestsAction(
  request: Request,
  context: Readonly<RouterContextProvider>,
) {
  const form = await request.formData();
  const intent = String(form.get("intent"));
  if (intent !== "approve-requests") throw data(null, { status: 400 });
  const requests = requestsIn(form);
  const timeOff = context.get(timeOffDataContext);
  const today = context.get(todayContext);
  const workerIds = [...new Set(requests.map(({ workerId }) => workerId))];
  const rolesOf = new Map(
    await askFga(context, (asker) =>
      Promise.all(
        workerIds.map(
          async (id) =>
            [id, await approverRolesOf(asker, id, { mutation: true })] as const,
        ),
      ),
    ),
  );
  const undecided: string[] = [];
  for (const { id, workerId, shown, occasionVersion } of requests) {
    const roles = { ...rolesOf.get(workerId)!, overrides: false };
    if (roles.own || roles.kinds.length === 0) {
      undecided.push("One request wasn’t decided: it isn’t yours to decide.");
      continue;
    }
    const result = await timeOff.decideTimeOff(
      {
        id,
        workerId,
        shown,
        roles,
        decision: "approved",
        ...(occasionVersion !== undefined && { occasionVersion }),
      },
      today,
    );
    if (result.ok) continue;
    const [found, worker] = await Promise.all([
      timeOff.ownTimeOff(workerId, id, today),
      context.get(timeDataContext).findWorker(workerId),
    ]);
    const text = undecidedText(found?.timeOff, result);
    undecided.push(worker ? `${worker.name}: ${text}` : text);
  }
  return {
    intent,
    ok: true,
    ...(undecided.length > 0 && { undecided }),
  } satisfies TimeOffFormResult;
}
