import { defineTool, listSize, note, ToolRefusal } from "@poc/tools";
import { z } from "zod";

import { waitingAmong, waitsForUser } from "../lib/waiting-requests.ts";
import { approvedByRule } from "./approval-fields.ts";
import type { TimeToolContext } from "./context.server.ts";
import { fittedApprovals } from "./fitted.ts";
import { pageAsked } from "./lists.ts";
import {
  approvedForOf,
  leaveNote,
  leaveOnlyRule,
  requestsLeaveOnly,
  teamLeave,
  teamLeaveOf,
  teamLeavePage,
  teamRequestsLink,
} from "./team.ts";

/** For an Administrator alone, with no number, whether there are any or not. */
const nobodyElseNote =
  "Requests that nobody else can decide aren't counted here: Team's Requests lists them for an Administrator under “Nobody else can decide”, at this result's `link`. Say both that they aren't counted and where they're listed, and never that nothing needs an Administrator.";

/**
 * The requests waiting for the User to decide: the Requested Leave they
 * could decide now of every Worker they are an Approver of
 * (`approvedForOf`), as Team's "Waiting for you" counts them
 * (`waitsForUser`), so none an Administrator could only override, and never
 * a request for an Arrival's Leave or Absence, which Team counts too. An
 * Archived Worker's request is among them, as in Team's count, and says
 * they're Archived: Archiving a Worker cancels their requests, so one is
 * there only if that was missed. It decides nothing: each request's link
 * opens it in Team, where an Approver decides.
 */
export const findLeaveRequests = defineTool({
  name: "find_leave_requests",
  description: [
    "The requests for Leave waiting for the User to decide, from the Workers they are an Approver of, by first day.",
    "Use it for what's waiting for them. You can't approve or decline a request: deciding is done in Time, so give the request's `link`, which opens it there.",
    "To point to all that waits, give this result's own `link` on the words \"Team's Requests\". It's the only link to Team itself: never write its address as the words, and never link to Team at any other address.",
    "Every request in it is theirs to decide now, so never say that one waits for someone else. It leaves out what waits for someone else, or for a later step than one they approved: find_team_leave and get_worker_leave give those, with who they wait for.",
    approvedByRule,
    leaveOnlyRule,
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
    link: z.string().describe("All that waits, in Team's Requests."),
    // Each is Requested, and theirs to decide: beside that, the roles it
    // waits for read as someone else's.
    requests: z.array(
      teamLeave.omit({ state: true, canDecide: true, waitsForText: true }),
    ),
  }),
  async run({ page = 1 }, context: TimeToolContext) {
    const approvedFor = await approvedForOf(context);
    if (approvedFor instanceof ToolRefusal) return approvedFor;
    const waiting = (await waitingAmong(context, approvedFor)).requests.filter(
      waitsForUser,
    );
    const found = await teamLeavePage(
      context,
      approvedFor,
      { requests: waiting.map(({ id }) => id) },
      page,
    );
    return fittedApprovals(
      found.leave.map((leave) => teamLeaveOf(leave, waiting)),
      (requests) => ({
        note: [
          leaveNote(requests, requestsLeaveOnly),
          ...(approvedFor.policies ? [nobodyElseNote] : []),
        ].join(" "),
        total: found.total,
        page: found.page,
        pages: found.pages,
        link: teamRequestsLink,
        requests,
      }),
    );
  },
});
