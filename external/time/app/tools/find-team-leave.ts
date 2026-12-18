import { defineTool, listSize, note, ToolRefusal } from "@poc/tools";
import { z } from "zod";

import type { TimeToolContext } from "./context.server.ts";
import { daysAsked, inOrderAndFew } from "./dates.ts";
import {
  leaveOnly,
  leaveOnlyRule,
  teamLeave,
  teamLeaveOf,
  teamOf,
} from "./team.ts";

/**
 * Who's on Leave between two dates among the User's Team (`teamOf`), from
 * the data layer's `teamLeave`: its Workers in use, as Team's who's off
 * covers them, but never their Absence or their Leave for an Arrival,
 * which who's off shows.
 */
export const findTeamLeave = defineTool({
  name: "find_team_leave",
  description: [
    "Who's on Leave between two dates, among the Workers the User is an Approver of: each piece of Leave touching the dates, Requested, Approved or Recorded, with its Worker, by first day.",
    "Use it for who's off or away over some dates, for an Approver planning cover. `state` says whether Leave is still only Requested.",
    leaveOnlyRule,
    `\`total\` is the exact number of pieces of Leave and \`workers\` of Workers they are of, however many rows are returned: at most ${listSize} a page.`,
    "It never includes the User's own Leave, and refuses a User who is nobody's Approver.",
  ].join(" "),
  kind: "reads",
  input: inOrderAndFew(
    z.object({
      ...daysAsked,
      page: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe("The page of Leave, from 1."),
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
    const team = await teamOf(context);
    if (team instanceof ToolRefusal) return team;
    const found = await context.timeOff.teamLeave(
      team,
      { between: { from, to } },
      { page, size: listSize },
    );
    return {
      note: leaveOnly,
      total: found.total,
      page: found.page,
      pages: found.pages,
      workers: found.workers,
      leave: found.leave.map(teamLeaveOf),
    };
  },
});
