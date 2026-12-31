import { defineTool, listSize, note, ToolRefusal } from "@poc/tools";
import { z } from "zod";

import type { TimeToolContext } from "./context.server.ts";
import { waitingAmong } from "../lib/waiting-requests.ts";
import { approvalRule, canDecideRule } from "./approval-fields.ts";
import { daysAsked, inOrderAndFew } from "./dates.ts";
import { fittedApprovals } from "./fitted.ts";
import { pageAsked } from "./lists.ts";
import {
  approvedForOf,
  leaveNote,
  leaveOnlyRule,
  teamLeave,
  teamLeaveOf,
  teamLeavePage,
} from "./team.ts";

/**
 * Who's on Leave between two dates among the Workers the User is an
 * Approver of (`approvedForOf`), from the data layer's `teamLeave`: those
 * in use, as Team's who's off covers them, so never an Archived Worker's,
 * but never their Absence or their Leave for an Arrival, which who's off
 * shows.
 */
export const findTeamLeave = defineTool({
  name: "find_team_leave",
  description: [
    "Who's on Leave between two dates, among the Workers the User is an Approver of: each piece of Leave touching the dates, Requested, Approved or Recorded, with its Worker, by first day.",
    "Use it for who's off or away over some dates, for an Approver planning cover. `state` says whether Leave is still only Requested.",
    approvalRule,
    canDecideRule,
    leaveOnlyRule,
    `\`total\` is the exact number of pieces of Leave and \`workers\` of Workers they are of, however many rows are returned: at most ${listSize} a page.`,
    "It never includes the User's own Leave, nor an Archived Worker's, and refuses a User who is nobody's Approver.",
  ].join(" "),
  kind: "reads",
  input: inOrderAndFew(
    z.object({
      ...daysAsked,
      page: pageAsked("Leave"),
    }),
  ),
  output: z.object({
    note,
    total: z.number(),
    page: z.number(),
    pages: z.number(),
    workers: z.number().describe("How many Workers the Leave is of."),
    leave: z.array(teamLeave),
  }),
  async run({ from, to, page = 1 }, context: TimeToolContext) {
    const approvedFor = await approvedForOf(context);
    if (approvedFor instanceof ToolRefusal) return approvedFor;
    const found = await teamLeavePage(
      context,
      approvedFor,
      { between: { from, to } },
      page,
    );
    const requested = found.leave.filter(({ state }) => state === "requested");
    const { requests: waiting } =
      requested.length > 0
        ? await waitingAmong(context, {
            ...approvedFor,
            managed: [...new Set(requested.map(({ workerId }) => workerId))],
          })
        : { requests: [] };
    return fittedApprovals(
      found.leave.map((leave) => teamLeaveOf(leave, waiting)),
      (leave) => ({
        note: leaveNote(leave),
        total: found.total,
        page: found.page,
        pages: found.pages,
        workers: found.workers,
        leave,
      }),
    );
  },
});
