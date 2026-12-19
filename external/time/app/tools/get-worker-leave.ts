import {
  defineTool,
  listSize,
  note,
  notFound,
  recordId,
  refuse,
  ToolRefusal,
} from "@poc/tools";
import { z } from "zod";

import { deciderOf, timeAccessOf } from "../lib/decider.ts";
import { leaveYearOn } from "../lib/leave-year.ts";
import { isTeamLeave, timeOffStates } from "../lib/time-off.ts";
import { readWorkerYear } from "../lib/worker-year.server.ts";
import type { TimeToolContext } from "./context.server.ts";
import { todayAsked, todayOf, todayRule } from "./dates.ts";
import {
  balanceFields,
  balanceFieldsOf,
  leaveYear,
  latestFirst,
  leaveYearOf,
  yearAsked,
} from "./leave-year-fields.ts";
import { listed, listOf, shortName } from "./lists.ts";
import {
  approvedForOf,
  leaveDays,
  leaveDaysOf,
  leaveOnly,
  leaveOnlyRule,
  teamTimeOffLink,
  teamWorker,
  teamWorkerOf,
} from "./team.ts";

/**
 * One Worker's Leave year for their Approver, read by the page's own
 * function (`readWorkerYear`) as their Time off tab in Team is, for a
 * Worker the User decides the time of (`can_decide_time`, asked afresh as
 * the tab asks it): of what the tab shows, only their Leave (`isTeamLeave`)
 * and the Balances of Leave Types. Their Absence, their Leave for an
 * Arrival and its Balance, and every Type of either are left out as if
 * they weren't there; so is why Leave was Declined or Cancelled, which is
 * in its History.
 */
export const getWorkerLeave = defineTool({
  name: "get_worker_leave",
  description: [
    "One Worker's Leave and Leave Balances in one Leave year, for a User who is their Approver: the Leave Types they have, what's left of each Entitlement, and their Leave in every state.",
    "Use it for how much leave a Worker has left, and what they've taken, booked or asked for.",
    "`worker` takes the Worker's id, never a name: find_team_leave and find_leave_requests give ids, and so does the Worker App's find_workers.",
    leaveOnlyRule,
    `\`leave\` holds at most ${listSize}, latest first, with \`total\` saying how many there are. Each names its Type by \`typeId\`: find the name in \`types\`.`,
    "A Balance's figures are all in its `unit`. `left` below nothing means over.",
    "Why Leave was Declined or Cancelled isn't returned: say that it was, and give its link. A request is decided in Time, at its link, never by the Assistant.",
    todayRule,
    "It answers for an Archived Worker too, with `archived` on `worker`: say that they are Archived, as find_team_leave leaves their Leave out.",
    "It refuses a User who is nobody's Approver, and finds no Worker they aren't an Approver of.",
  ].join(" "),
  kind: "reads",
  input: z.object({
    worker: recordId.describe("The Worker's id."),
    year: yearAsked,
    today: todayAsked,
  }),
  output: z.object({
    note,
    worker: teamWorker,
    leaveYear,
    link: z.string().describe("Their Time off in Team, in this Leave year."),
    types: listOf(
      z.object({
        id: z.string(),
        name: z.string(),
        needsApproval: z
          .boolean()
          .optional()
          .describe("Left out for a Type they may no longer ask for."),
      }),
    ),
    balances: listOf(z.object(balanceFields)),
    leave: listOf(
      z.object({
        typeId: z.string(),
        state: z.enum(timeOffStates),
        ...leaveDays,
        link: z.string(),
      }),
    ),
  }),
  async run(
    { worker: workerId, year: asked, today: theirs },
    context: TimeToolContext,
  ) {
    const today = todayOf(theirs, context.today);
    if (today instanceof ToolRefusal) return today;
    const approvedFor = await approvedForOf(context);
    if (approvedFor instanceof ToolRefusal) return approvedFor;
    const decider = deciderOf(
      await timeAccessOf(context.asker, workerId),
      approvedFor.owned.includes(workerId),
    );
    if (decider === "own") {
      return refuse(
        "That is the User's own Worker, and nobody is their own Approver. Use get_my_time_off for their own Time off.",
      );
    }
    if (decider !== "decide") return notFound("Worker");
    const [worker, found] = await Promise.all([
      context.time.findWorker(workerId),
      context.timeOff.workerPolicy(workerId),
    ]);
    if (!worker || !found) return notFound("Worker");
    const year = asked ?? leaveYearOn(found.policy.leaveYear, today);
    const read = await readWorkerYear(context, found, year, today);
    if (!read) return notFound("Worker");
    const { view } = read;

    const leave = [...view.timeOff, ...view.declinedAndCancelled]
      .filter(isTeamLeave)
      .sort(latestFirst);
    const balances = view.balances.filter(
      (balance) => balance.year === year && balance.type.family === "leave",
    );
    // The Leave Types they may ask for that aren't for an Arrival, and any
    // their Leave or Balances name.
    const offered = new Map(
      view.offered
        .filter(({ family, arrival }) => family === "leave" && !arrival)
        .map((type) => [type.id, type]),
    );
    const shown = new Set([
      ...offered.keys(),
      ...leave.map(({ typeId }) => typeId),
      ...balances.map(({ type }) => type.id),
    ]);

    return {
      note: leaveOnly,
      worker: teamWorkerOf(worker),
      leaveYear: leaveYearOf(year, view.bounds),
      link: teamTimeOffLink(workerId, { year }),
      types: listed(
        read.types
          .filter(({ id }) => shown.has(id))
          .map(({ id, name }) => ({
            id,
            name: shortName(name),
            needsApproval: offered.get(id)?.approval,
          })),
      ),
      balances: listed(balances.map(balanceFieldsOf)),
      leave: listed(
        leave.flatMap((piece) =>
          // Only Open Absence has no last day, and it isn't Leave.
          piece.lastDay === null || piece.days === null
            ? []
            : [
                {
                  typeId: piece.typeId,
                  state: piece.state,
                  ...leaveDaysOf({
                    ...piece,
                    lastDay: piece.lastDay,
                    days: piece.days,
                  }),
                  // Opened in the Leave year it starts in, as the page opens it.
                  link: teamTimeOffLink(workerId, {
                    year: leaveYearOn(found.policy.leaveYear, piece.firstDay),
                    timeOffId: piece.id,
                  }),
                },
              ],
        ),
      ),
    };
  },
});
