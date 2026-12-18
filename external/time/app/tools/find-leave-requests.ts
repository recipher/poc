import { defineTool, listSize, note, ToolRefusal } from "@poc/tools";
import { z } from "zod";

import type { TimeToolContext } from "./context.server.ts";
import {
  leaveOnly,
  leaveOnlyRule,
  teamLeave,
  teamLeaveOf,
  teamOf,
} from "./team.ts";

/**
 * The requests waiting for the User to decide: the Requested Leave of
 * their Team (`teamOf`), from the data layer's `teamLeave`, of every Worker
 * of it, as Team counts them, but never a request for an Arrival's Leave,
 * which Team counts too. It decides nothing: each request's link opens it
 * in Team, where an Approver decides.
 */
export const findLeaveRequests = defineTool({
  name: "find_leave_requests",
  description: [
    "The requests for Leave waiting for the User to decide, from the Workers they are an Approver of, by first day.",
    "Use it for what's waiting for them. The Assistant can't approve or decline a request: deciding is done in Time, so give the request's `link`, which opens it there.",
    leaveOnlyRule,
    `\`total\` is the exact number waiting, however many rows are returned: at most ${listSize} a page.`,
    "It never includes the User's own requests, which another decides, and refuses a User who is nobody's Approver.",
  ].join(" "),
  kind: "reads",
  input: z.object({
    page: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe("The page of requests, from 1."),
  }),
  output: z.object({
    note,
    total: z.number(),
    page: z.number(),
    pages: z.number(),
    requests: z.array(teamLeave.omit({ state: true })),
  }),
  async run({ page = 1 }, context: TimeToolContext) {
    const team = await teamOf(context);
    if (team instanceof ToolRefusal) return team;
    const found = await context.timeOff.teamLeave(
      team,
      { toDecide: true },
      { page, size: listSize },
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
