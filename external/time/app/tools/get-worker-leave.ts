import {
  defineTool,
  listSize,
  note,
  notFound,
  refuse,
  ToolRefusal,
} from "@poc/tools";
import { z } from "zod";

import { leaveYearOn } from "../lib/leave-year.ts";
import { isTeamLeave, timeOffStates } from "../lib/time-off.ts";
import { readWorkerYear } from "../lib/worker-year.server.ts";
import type { TimeToolContext } from "./context.server.ts";
import {
  balanceFields,
  balanceFieldsOf,
  leaveYear,
  leaveYearOf,
} from "./leave-year-fields.ts";
import { listed, listOf } from "./lists.ts";
import { recordId } from "./record-id.ts";
import {
  leaveDays,
  leaveDaysOf,
  leaveOnly,
  leaveOnlyRule,
  teamOf,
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
    "It refuses a User who is nobody's Approver, and finds no Worker they aren't an Approver of.",
  ].join(" "),
  kind: "reads",
  input: z.object({
    worker: recordId.describe("The Worker's id."),
    year: z
      .number()
      .int()
      .min(1000)
      .max(9999)
      .optional()
      .describe(
        "The Leave year, by the calendar year it starts in. Leave out for the Leave year today falls in.",
      ),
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
  async run({ worker: workerId, year: asked }, context: TimeToolContext) {
    const team = await teamOf(context);
    if (team instanceof ToolRefusal) return team;
    if (team.own.includes(workerId)) {
      return refuse(
        "That is the User's own Worker, and nobody is their own Approver. Use get_my_time_off for their own Time off.",
      );
    }
    const decides = await context.asker.check(
      `worker:${workerId}`,
      "can_decide_time",
    );
    if (!decides) return notFound("Worker");
    const [worker, found] = await Promise.all([
      context.time.findWorker(workerId),
      context.timeOff.workerPolicy(workerId),
    ]);
    if (!worker || !found) return notFound("Worker");
    const year = asked ?? leaveYearOn(found.policy.leaveYear, context.today);
    const read = await readWorkerYear(context, found, year, context.today);
    if (!read) return notFound("Worker");
    const { view } = read;

    const leave = [...view.timeOff, ...view.declinedAndCancelled]
      .filter(isTeamLeave)
      .sort((a, b) =>
        a.firstDay < b.firstDay ? 1 : a.firstDay > b.firstDay ? -1 : 0,
      );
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
            name,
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
