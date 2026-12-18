import { defineTool, listSize, note, ToolRefusal } from "@poc/tools";
import { z } from "zod";

import { leaveYearOn } from "../lib/leave-year.ts";
import { families } from "../lib/policies.ts";
import { timeOffStates } from "../lib/time-off.ts";
import { readWorkerYear } from "../lib/worker-year.server.ts";
import type { TimeToolContext } from "./context.server.ts";
import { listed, listOf } from "./lists.ts";
import { myTimeOffLink } from "./my-time-off-link.ts";
import { noWorkerOfTheirOwn, ownWorkerOf } from "./own-worker.ts";

/** What a Balance's figures count, by the unit its Type or Arrival counts in. */
const counted = {
  days: "working days",
  hours: "minutes",
  weeks: "calendar days",
} as const;

/** A Balance: what's left of one Entitlement, and what took the rest. */
const balance = z.object({
  typeId: z.string(),
  unit: z
    .enum(["working days", "minutes", "calendar days"])
    .describe("What every figure of this Balance counts."),
  entitlement: z
    .number()
    .nullable()
    .describe("null for leave with no limit but its Window."),
  taken: z.number(),
  booked: z.number(),
  awaiting: z.number().describe("Requested, awaiting a decision."),
  left: z
    .number()
    .nullable()
    .describe("Below nothing when over. null with no limit."),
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
 * what's left and the Window, never the Arrival. It gives no reason for
 * Time off Declined or Cancelled, which is in its History, and nothing of
 * their Timesheet, Working patterns, Policies or Adjustments.
 */
export const getMyTimeOff = defineTool({
  name: "get_my_time_off",
  description: [
    "The User's own Time off in one Leave year, as their My time off page shows it: the Types they may take, their Balances (what's left of each Entitlement), and their Time off, Leave and Absence alike, in every state.",
    "Use it for what leave they have left, and for what they've taken, booked or asked for. It is only ever about the User themself.",
    `\`timeOff\` holds at most ${listSize}, latest first, with \`total\` saying how many there are. Each names its Type by \`typeId\`: find the name in \`types\`.`,
    "A Balance's figures are all in its `unit`. One with a `window` is of parental leave: it is counted for one Arrival, not for the Leave year, and may be taken only from the window's `firstDay` to its `lastDay`. `left` below nothing means over; null means no limit but the window.",
    "Why Time off was Declined or Cancelled isn't returned: say that it was, and give its link, where the User can read the reason.",
    "It refuses a User who has no Worker of their own.",
  ].join(" "),
  kind: "reads",
  input: z.object({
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
    leaveYear: z.object({
      year: z.number(),
      firstDay: z.string(),
      lastDay: z.string(),
    }),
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
        startsAfternoon: z.literal(true).optional(),
        endsMorning: z.literal(true).optional(),
        days: z
          .number()
          .nullable()
          .describe(
            "The Working days it counts, or calendar days with `inCalendarDays`. null while it has no end date.",
          ),
        inCalendarDays: z.literal(true).optional(),
        forArrival: z
          .literal(true)
          .optional()
          .describe("Parental leave, counted against its Arrival's Balance."),
        link: z.string(),
      }),
    ),
  }),
  async run({ year: asked }, context: TimeToolContext) {
    const own = await ownWorkerOf(context);
    if (own instanceof ToolRefusal) return own;
    const year = asked ?? leaveYearOn(own.policy.leaveYear, context.today);
    const read = await readWorkerYear(context, own, year, context.today);
    if (!read) return noWorkerOfTheirOwn();
    const { view } = read;

    const timeOff = [...view.timeOff, ...view.declinedAndCancelled].sort(
      (a, b) =>
        a.firstDay < b.firstDay ? 1 : a.firstDay > b.firstDay ? -1 : 0,
    );
    const offered = new Map(view.offered.map((type) => [type.id, type]));
    const shown = new Set([
      ...offered.keys(),
      ...timeOff.map(({ typeId }) => typeId),
      ...view.arrivalCards.map(({ typeId }) => typeId),
    ]);
    const settled = timeOff.some(
      ({ state }) => state === "declined" || state === "cancelled",
    );
    const notes = [
      settled &&
        "Why Time off was Declined or Cancelled isn't given here: its link opens it in My time off, where the User can read the reason.",
      timeOff.length > listSize &&
        `Only the latest ${listSize} of the ${timeOff.length} are listed: the rest are in My time off.`,
    ].filter((sentence) => sentence !== false);

    return {
      ...(notes.length > 0 && { note: notes.join(" ") }),
      leaveYear: {
        year,
        firstDay: view.bounds.start,
        lastDay: view.bounds.end,
      },
      link: myTimeOffLink(year),
      types: listed(
        read.types
          .filter(({ id }) => shown.has(id))
          .map(({ id, name, family }) => ({
            id,
            name,
            family,
            offered: offered.has(id),
            needsApproval: offered.get(id)?.approval,
          })),
      ),
      balances: listed([
        ...view.balances
          .filter((balance) => balance.year === year)
          .map(
            ({ type, unit, entitlement, taken, booked, awaiting, left }) => ({
              typeId: type.id,
              unit: counted[unit],
              entitlement: entitlement.days,
              taken,
              booked,
              awaiting,
              left,
            }),
          ),
        ...view.arrivalCards.map((card) => ({
          typeId: card.typeId,
          unit: counted[card.unit],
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
      ]),
      timeOff: listed(
        timeOff.map((piece) => ({
          typeId: piece.typeId,
          state: piece.state,
          firstDay: piece.firstDay,
          lastDay: piece.lastDay,
          ...(piece.startsAfternoon && { startsAfternoon: true as const }),
          ...(piece.endsMorning && { endsMorning: true as const }),
          days: piece.days,
          ...(piece.unit === "weeks" && { inCalendarDays: true as const }),
          ...(piece.arrivalId !== null && { forArrival: true as const }),
          // Opened in the Leave year it starts in, as the page opens it.
          link: myTimeOffLink(
            leaveYearOn(own.policy.leaveYear, piece.firstDay),
            piece.id,
          ),
        })),
      ),
    };
  },
});
