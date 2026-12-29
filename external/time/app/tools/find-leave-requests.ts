import { defineTool, listSize, note, ToolRefusal } from "@poc/tools";
import { z } from "zod";

import type { TimeToolContext } from "./context.server.ts";
import { calendarDaysRule } from "./leave-year-fields.ts";
import { pageAsked } from "./lists.ts";
import {
  approvedForOf,
  leaveOnly,
  leaveOnlyRule,
  teamLeave,
  teamLeaveOf,
  teamLeavePage,
} from "./team.ts";

/**
 * The requests waiting for the User to decide: the Requested Leave of
 * every Worker they are an Approver of (`approvedForOf`), from the data
 * layer's `teamLeave`, as Team counts them, but never a request for an
 * Arrival's Leave, which Team counts too. An Archived Worker's request
 * is among them, as in Team's count, and says they're Archived: Archiving
 * a Worker cancels their requests, so one is there only if that was
 * missed. It decides nothing: each request's link opens it in Team, where
 * an Approver decides.
 */
export const findLeaveRequests = defineTool({
  name: "find_leave_requests",
  description: [
    "The requests for Leave waiting for the User to decide, from the Workers they are an Approver of, by first day.",
    "Use it for what's waiting for them. You can't approve or decline a request: deciding is done in Time, so give the request's `link`, which opens it there.",
    leaveOnlyRule,
    calendarDaysRule,
    `\`total\` is the exact number waiting, however many rows are returned: at most ${listSize} a page.`,
    "It never includes the User's own requests, which another decides, and refuses a User who is nobody's Approver.",
  ].join(" "),
  kind: "reads",
  input: z.object({
    page: pageAsked("requests"),
  }),
  output: z.object({
    note,
    total: z.number(),
    page: z.number(),
    pages: z.number(),
    requests: z.array(teamLeave.omit({ state: true })),
  }),
  async run({ page = 1 }, context: TimeToolContext) {
    const approvedFor = await approvedForOf(context);
    if (approvedFor instanceof ToolRefusal) return approvedFor;
    const found = await teamLeavePage(
      context,
      approvedFor,
      { toDecide: true },
      page,
    );
    return {
      note: leaveOnly,
      total: found.total,
      page: found.page,
      pages: found.pages,
      // Each is Requested, so `state` isn't declared, and is removed.
      requests: found.leave.map(teamLeaveOf),
    };
  },
});
