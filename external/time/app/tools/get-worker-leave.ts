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

import { decidingOf } from "../lib/approval-steps.ts";
import { approverRolesOf, deciderOf, timeAccessOf } from "../lib/decider.ts";
import { leaveYearHolding, leaveYearsNamed } from "../lib/leave-year.ts";
import { asTeamLeave, timeOffStates } from "../lib/time-off.ts";
import { readWorkerYear } from "../lib/worker-year.server.ts";
import {
  approvalFields,
  approvalRule,
  canDecideField,
  canDecideRule,
  decidingFieldsOf,
} from "./approval-fields.ts";
import type { TimeToolContext } from "./context.server.ts";
import { todayAsked, todayOf, todayRule } from "./dates.ts";
import { fitted } from "./fitted.ts";
import {
  accrualFields,
  accrualFieldsOf,
  balanceFields,
  balanceFieldsOf,
  balanceRule,
  calendarDaysNote,
  typeInCalendarDaysFields,
  typeInCalendarDaysFieldsOf,
  accruing,
  accruingNote,
  beyondEarnedNote,
  forNextYearNote,
  expectedNote,
  leaveYears,
  leaveYearsRule,
  leaveYearsShown,
  latestFirst,
  yearAsked,
  typesShown,
} from "./leave-year-fields.ts";
import { listed, listOf, shortName } from "./lists.ts";
import {
  noneYetField,
  noneYetFieldOf,
  noneYetNote,
  noneYetRule,
} from "./none-yet-field.ts";
import {
  brokenLimitNote,
  schedulingField,
  schedulingOf,
  schedulingRule,
} from "./scheduling-fields.ts";
import {
  serviceField,
  serviceFieldOf,
  serviceNotesOf,
  serviceRule,
  withinNextStep,
} from "./service-fields.ts";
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
import {
  withinBalancesOf,
  withinField,
  withinNote,
  withinRule,
} from "./within-fields.ts";

/**
 * One Worker's Leave year for their Approver, read by the page's own
 * function (`readWorkerYear`) as their Time off tab in Team is, for a
 * Worker the User decides the time of (`can_decide_time`, asked afresh as
 * the tab asks it): of what the tab shows, only their Leave (`asTeamLeave`)
 * and the Balances of Leave Types. Their Absence, their Leave for an
 * Arrival and its Balance, and every Type of either are left out as if
 * they weren't there. Leave for an Occasion is given by its Type alone,
 * marked as having what's left on the page, or once its Type has a Balance,
 * as not in it (ADR 0103), and Leave counted
 * per Rolling period has a Balance read for today. Why Leave was
 * Declined or Cancelled is left out too: it's in its History.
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
    leaveYearsRule,
    balanceRule,
    noneYetRule,
    serviceRule,
    withinRule,
    "A Type with `leftInTeam` has no Balance here: never say it has nothing left, or no limit. Say that what's left of it is on the Worker's page in Team, and give the result's `link`. Never ask what such leave is for, or guess it.",
    schedulingRule,
    approvalRule,
    canDecideRule,
    "Why Leave was Declined or Cancelled isn't returned: say that it was, and give its link. A request is decided in Time, at its link, never by you.",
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
    leaveYears,
    link: z.string().describe("Their Time off in Team, in this Leave year."),
    types: listOf(
      z.object({
        id: z.string(),
        name: z.string(),
        needsApproval: z
          .boolean()
          .optional()
          .describe("Left out for a Type they may no longer ask for."),
        leftInTeam: z
          .literal(true)
          .optional()
          .describe("What's left of it isn't given here, only at `link`."),
        ...typeInCalendarDaysFields,
      }),
    ),
    balances: listOf(
      z.object({
        ...balanceFields,
        ...accrualFields,
        ...noneYetField,
        ...serviceField,
        ...schedulingField,
        ...withinField,
      }),
    ),
    leave: listOf(
      z.object({
        typeId: z.string(),
        state: z.enum(timeOffStates),
        ...leaveDays,
        notInBalance: z
          .literal(true)
          .optional()
          .describe("It isn't counted in its Type's Balance here."),
        ...approvalFields,
        ...canDecideField,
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
    const year = asked ?? leaveYearHolding(found.leaveYears, today).year;
    const [read, open, roles] = await Promise.all([
      readWorkerYear(context, found, year, today),
      context.timeOff.openRequests([workerId]),
      approverRolesOf(context.asker, workerId),
    ]);
    if (!read) return notFound("Worker");
    const { view } = read;

    const leave = [...view.timeOff, ...view.declinedAndCancelled]
      .flatMap((piece) => asTeamLeave(piece) ?? [])
      .sort(latestFirst);
    const balances = view.balances.filter(
      (balance) => balance.year === year && balance.type.family === "leave",
    );
    const linkOf = (piece: { id: string; firstDay: string }) =>
      // Opened in the Leave year it starts in, as the page opens it.
      teamTimeOffLink(workerId, {
        year: leaveYearHolding(found.leaveYears, piece.firstDay).year,
        timeOffId: piece.id,
      });
    // What's beyond what's earned, and the last day a total could start, go
    // by their Standing Leave alone, or either would tell of the rest.
    const standingLeave = view.timeOff.flatMap(
      (piece) => asTeamLeave(piece) ?? [],
    );
    const scheduled = withinNextStep(balances).map((balance) => ({
      balance,
      scheduling: schedulingOf(
        { ...view, timeOff: standingLeave },
        balance,
        today,
        linkOf,
      ),
    }));
    const shownBalances = scheduled.map(({ balance, scheduling }) => ({
      ...balanceFieldsOf(balance),
      ...accrualFieldsOf(balance, today, standingLeave, linkOf),
      ...noneYetFieldOf(balance),
      ...serviceFieldOf(balance, { today, forApprover: true }),
      ...scheduling.fields,
    }));
    const notAgreed = shownBalances.flatMap(
      ({ scheduling }) =>
        scheduling?.brokenLimits.filter(({ agreed }) => !agreed) ?? [],
    );
    const beyond = shownBalances.flatMap(
      ({ beyondEarned }) => beyondEarned ?? [],
    );
    const rollingLeave = view.rollingCards.filter(
      ({ family }) => family === "leave",
    );
    const types = typesShown(
      read.types,
      view.offered.filter(
        ({ family, arrival }) => family === "leave" && !arrival,
      ),
      [
        ...leave.map(({ typeId }) => typeId),
        ...balances.map(({ type }) => type.id),
      ],
    );

    const withBalance = new Set([
      ...balances.map(({ type }) => type.id),
      ...rollingLeave.map(({ typeId }) => typeId),
    ]);
    const freshEachTime = new Set(
      view.offered.flatMap(({ id, occasion }) => (occasion ? [id] : [])),
    );

    const waiting = new Map(
      open.map(({ id, approval }) => {
        const { passing } = decidingOf(approval, roles, context.user.id);
        return [id, { approval, canDecide: passing.may === "pass" }];
      }),
    );

    const lists = {
      types: listed(
        types.map(({ type: { id, name }, offered }) => ({
          id,
          name: shortName(name),
          needsApproval: offered?.approval,
          ...(offered?.occasion && { leftInTeam: true as const }),
          ...typeInCalendarDaysFieldsOf(offered, withBalance),
        })),
      ),
      balances: listed([
        ...shownBalances,
        ...withinBalancesOf(rollingLeave, today),
      ]),
      leave: listed(
        leave.map((piece) => ({
          typeId: piece.typeId,
          state: piece.state,
          ...leaveDaysOf(piece),
          // It counts by itself for good, though its Type has a Balance by
          // now (ADR 0103).
          ...(piece.occasionId !== null &&
            !freshEachTime.has(piece.typeId) && {
              notInBalance: true as const,
            }),
          ...decidingFieldsOf(waiting.get(piece.id)),
          link: linkOf(piece),
        })),
      ),
    };
    const result = {
      note: [
        leaveOnly,
        ...serviceNotesOf(balances),
        shownBalances.some(({ noneYet }) => noneYet) && noneYetNote,
        accruing(shownBalances) && accruingNote,
        shownBalances.some(({ forNextYear }) => forNextYear) && forNextYearNote,
        shownBalances.some(
          ({ expected, notKnownUntil }) => expected ?? notKnownUntil,
        ) && expectedNote,
        beyond.length > 0 && beyondEarnedNote,
        beyond.some(({ state }) => state === "requested") &&
          "Approving a request of it that's awaiting a decision is the agreement to take it early, and it's decided in Time, at its link, never by you.",
        notAgreed.length > 0 && brokenLimitNote,
        notAgreed.some(({ state }) => state === "requested") &&
          "Approving a request that breaks a Limit agrees to it, and it's decided in Time, at that request's own `link`, never by you.",
        ...scheduled.flatMap(({ scheduling }) => scheduling.notes),
        withinNote(rollingLeave, today),
        calendarDaysNote([
          ...lists.types.items,
          ...lists.balances.items,
          ...lists.leave.items,
        ]),
      ]
        .filter((sentence) => sentence !== false)
        .join(" "),
      worker: teamWorkerOf(worker),
      leaveYears: leaveYearsShown(leaveYearsNamed(found.leaveYears, year), {
        forApprover: true,
      }),
      link: teamTimeOffLink(workerId, { year }),
      ...lists,
    };
    return fitted(result, "on their page in Team");
  },
});
