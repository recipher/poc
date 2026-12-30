import { defineTool, listSize, note, ToolRefusal } from "@poc/tools";
import { z } from "zod";

import { leaveYearHolding, leaveYearsNamed } from "../lib/leave-year.ts";
import { families } from "../lib/policies.ts";
import { timeOffStates } from "../lib/time-off.ts";
import {
  countsAgainstNothing,
  readWorkerYear,
} from "../lib/worker-year.server.ts";
import {
  approvalFields,
  approvalFieldsOf,
  approvalRule,
} from "./approval-fields.ts";
import type { TimeToolContext } from "./context.server.ts";
import {
  datedBalancesOf,
  datedFields,
  datedRule,
  givesField,
  givesOf,
} from "./dated-fields.ts";
import { todayAsked, todayOf, todayRule } from "./dates.ts";
import { fitted } from "./fitted.ts";
import {
  accrualFields,
  accrualFieldsOf,
  balanceFields,
  balanceFieldsOf,
  balanceRule,
  calendarDaysFields,
  calendarDaysFieldsOf,
  calendarDaysNote,
  notCountedFieldOf,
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
  unitWords,
  yearAsked,
  halves,
  halvesOf,
  typesShown,
} from "./leave-year-fields.ts";
import { listed, listOf, shortName } from "./lists.ts";
import { myTimeOffLink } from "./my-time-off-link.ts";
import { noWorkerOfTheirOwn, ownWorkerOf } from "./own-worker.ts";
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
  withinBalancesOf,
  withinField,
  withinNote,
  withinRule,
} from "./within-fields.ts";

const balance = z.object({
  ...balanceFields,
  ...accrualFields,
  ...noneYetField,
  ...serviceField,
  ...schedulingField,
  ...datedFields,
  ...withinField,
  window: z
    .object({ firstDay: z.string(), lastDay: z.string(), ended: z.boolean() })
    .optional()
    .describe(
      "Only on a Balance of parental leave, which is for one Arrival and not for the Leave year: when that leave may be taken.",
    ),
});

/**
 * The User's own Leave year as My time off shows it, read by the page's own
 * function (`readWorkerYear`) for the Worker the page would show them
 * (`ownWorkerOf`): the Types they may take, their Balances, and their Time
 * off, Absence included. Of their parental leave it gives the Time off,
 * what's left and the Window, never the Arrival. Of an
 * Occasion it gives the date and what's left, never what it's for, and of a
 * Type counted per Occasion what their Policy gives for each thing on its
 * list (ADR 0103). A Type counted per Rolling period has a Balance read for
 * today. It gives no reason for Time off Declined or Cancelled,
 * which is in its History, and nothing else of their Policies, nor of their
 * Timesheet, Working patterns or Adjustments.
 */
export const getMyTimeOff = defineTool({
  name: "get_my_time_off",
  description: [
    "The User's own Time off in one Leave year, as their My time off page shows it: the Types they may take, their Balances (what's left of each Entitlement), and their Time off, Leave and Absence alike, in every state.",
    "Use it for what leave they have left, and for what they've taken, booked or asked for. It is only ever about the User themself.",
    `\`timeOff\` holds at most ${listSize}, latest first, with \`total\` saying how many there are. Each names its Type by \`typeId\`: find the name in \`types\`.`,
    "A Balance's figures are all in its `unit`. One with a `window` is of parental leave: it is counted for one Arrival, not for the Leave year, and may be taken only from the window's `firstDay` to its `lastDay`. `left` below nothing means over. On one with a `window`, null means no limit but the window.",
    datedRule,
    withinRule,
    leaveYearsRule,
    balanceRule,
    noneYetRule,
    serviceRule,
    schedulingRule,
    approvalRule,
    "Why Time off was Declined or Cancelled isn't returned: say that it was, and give its link, where the User can read the reason. Say nothing of what the reason was or wasn't, their Balance included.",
    todayRule,
    "It refuses a User who has no Worker of their own.",
  ].join(" "),
  kind: "reads",
  input: z.object({
    year: yearAsked,
    today: todayAsked,
  }),
  output: z.object({
    note,
    leaveYears,
    link: z.string().describe("My time off, in this Leave year."),
    types: listOf(
      z.object({
        id: z.string(),
        name: z.string(),
        family: z.enum(families),
        offered: z
          .boolean()
          .describe(
            "Whether they may ask for it now. false for a Type they only have Time off of.",
          ),
        needsApproval: z.boolean().optional(),
        ...typeInCalendarDaysFields,
        ...givesField,
      }),
    ),
    balances: listOf(balance),
    timeOff: listOf(
      z.object({
        typeId: z.string(),
        state: z.enum(timeOffStates),
        firstDay: z.string(),
        lastDay: z
          .string()
          .nullable()
          .describe("null for Open Absence, which has no end date yet."),
        ...halves,
        days: z
          .number()
          .nullable()
          .describe(
            "The Working days it counts, or calendar days with `inCalendarDays`. null while it has no end date.",
          ),
        ...calendarDaysFields,
        forArrival: z
          .literal(true)
          .optional()
          .describe("Parental leave, counted against its Arrival's Balance."),
        dated: datedFields.dated.describe(
          "Only on Time off for one thing: the day that thing happens or began.",
        ),
        countsAgainstNothing: z
          .literal(true)
          .optional()
          .describe(
            "It counts against no Balance: its Type now gives an amount each time something happens, and it isn't for any one thing.",
          ),
        ...approvalFields,
        link: z.string(),
      }),
    ),
  }),
  async run({ year: asked, today: theirs }, context: TimeToolContext) {
    const today = todayOf(theirs, context.today);
    if (today instanceof ToolRefusal) return today;
    const own = await ownWorkerOf(context);
    if (own instanceof ToolRefusal) return own;
    const year = asked ?? leaveYearHolding(own.leaveYears, today).year;
    const [read, open] = await Promise.all([
      readWorkerYear(context, own, year, today),
      context.timeOff.openRequests([own.worker.id]),
    ]);
    if (!read) return noWorkerOfTheirOwn();
    const { view } = read;

    const timeOff = [...view.timeOff, ...view.declinedAndCancelled].sort(
      latestFirst,
    );
    const anySettled = timeOff.some(
      ({ state }) => state === "declined" || state === "cancelled",
    );
    const linkOf = (piece: { id: string; firstDay: string }) =>
      // Opened in the Leave year it starts in, as the page opens it.
      myTimeOffLink(
        leaveYearHolding(own.leaveYears, piece.firstDay).year,
        piece.id,
      );
    const inYear = view.balances.filter((balance) => balance.year === year);
    const scheduled = withinNextStep(inYear).map((balance) => ({
      balance,
      scheduling: schedulingOf(view, balance, today, linkOf),
    }));
    const balances = scheduled.map(({ balance, scheduling }) => ({
      ...balanceFieldsOf(balance),
      ...accrualFieldsOf(balance, today, view.timeOff, linkOf),
      ...noneYetFieldOf(balance),
      ...serviceFieldOf(balance, { today, forApprover: false }),
      ...scheduling.fields,
    }));
    const by = {
      startDate: view.employed.startDate,
      patterns: view.calendar.patterns ?? [],
      today,
    };
    const dated = datedBalancesOf(view.occasions, view.bounds, by, (date) =>
      myTimeOffLink(leaveYearHolding(own.leaveYears, date).year),
    );
    const dates = new Map(view.occasions.map(({ id, date }) => [id, date]));
    const withBalance = new Set([
      ...balances.map(({ typeId }) => typeId),
      ...view.rollingCards.map(({ typeId }) => typeId),
      ...view.arrivalCards.map(({ typeId }) => typeId),
    ]);
    const lists = {
      types: listed(
        typesShown(read.types, view.offered, [
          ...timeOff.map(({ typeId }) => typeId),
          ...view.arrivalCards.map(({ typeId }) => typeId),
          ...dated.map(({ typeId }) => typeId),
        ]).map(({ type: { id, name, family }, offered }) => ({
          id,
          name: shortName(name),
          family,
          offered: offered !== undefined,
          needsApproval: offered?.approval,
          ...typeInCalendarDaysFieldsOf(offered, withBalance),
          ...(offered?.occasion && { gives: givesOf(offered.occasion, by) }),
        })),
      ),
      balances: listed([
        ...balances,
        ...view.arrivalCards.map((card) => ({
          typeId: card.typeId,
          unit: unitWords[card.unit],
          ...notCountedFieldOf(card),
          entitlement: card.allowance,
          taken: card.taken,
          booked: card.booked,
          awaiting: card.awaiting,
          left: card.left,
          window: {
            firstDay: card.window.first,
            lastDay: card.window.last,
            ended: card.ended,
          },
        })),
        ...withinBalancesOf(view.rollingCards, today),
        ...dated,
      ]),
      timeOff: listed(
        timeOff.map((piece) => ({
          typeId: piece.typeId,
          state: piece.state,
          firstDay: piece.firstDay,
          lastDay: piece.lastDay,
          ...halvesOf(piece),
          days: piece.days,
          ...calendarDaysFieldsOf(piece),
          ...(piece.arrivalId !== null && { forArrival: true as const }),
          ...(piece.occasionId !== null && {
            dated: dates.get(piece.occasionId),
          }),
          ...(countsAgainstNothing(read.policy, piece) && {
            countsAgainstNothing: true as const,
          }),
          ...approvalFieldsOf(open.find(({ id }) => id === piece.id)?.approval),
          // Opened in the Leave year it starts in, as the page opens it.
          link: myTimeOffLink(
            leaveYearHolding(own.leaveYears, piece.firstDay).year,
            piece.id,
          ),
        })),
      ),
    };
    const notes = [
      ...serviceNotesOf(inYear),
      balances.some(({ noneYet }) => noneYet) && noneYetNote,
      accruing(balances) && accruingNote,
      balances.some(({ forNextYear }) => forNextYear) && forNextYearNote,
      balances.some(
        ({ expected, notKnownUntil }) => expected ?? notKnownUntil,
      ) && expectedNote,
      balances.some(({ beyondEarned }) => beyondEarned) && beyondEarnedNote,
      balances.some(({ scheduling }) =>
        scheduling?.brokenLimits.some(({ agreed }) => !agreed),
      ) && brokenLimitNote,
      ...scheduled.flatMap(({ scheduling }) => scheduling.notes),
      withinNote(view.rollingCards, today),
      calendarDaysNote([
        ...lists.types.items,
        ...lists.balances.items,
        ...lists.timeOff.items,
      ]),
      anySettled &&
        "Why Time off was Declined or Cancelled isn't given here: its link opens it in My time off, where the User can read the reason.",
      timeOff.length > listSize &&
        `Only the latest ${listSize} of the ${timeOff.length} are listed: the rest are in My time off.`,
    ].filter((sentence) => sentence !== false);

    const result = {
      ...(notes.length > 0 && { note: notes.join(" ") }),
      leaveYears: leaveYearsShown(leaveYearsNamed(own.leaveYears, year), {
        forApprover: false,
      }),
      link: myTimeOffLink(year),
      ...lists,
    };
    return fitted(result, "in My time off");
  },
});
