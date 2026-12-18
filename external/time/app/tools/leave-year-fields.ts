import { z } from "zod";

import type { Balance } from "../lib/balances.ts";
import type { LeaveYearBounds } from "../lib/leave-year.ts";

/** What a Balance's figures count, in the model's words, by the unit its Type or Arrival counts in. */
export const unitWords = {
  days: "working days",
  hours: "minutes",
  weeks: "calendar days",
} as const;

/** The Leave year a Tool is asked for. */
export const yearAsked = z
  .number()
  .int()
  .min(1000)
  .max(9999)
  .optional()
  .describe(
    "The Leave year, by the calendar year it starts in. Leave out for the Leave year today falls in.",
  );

/** Orders Time off latest first, by its first day. */
export const latestFirst = (
  a: { firstDay: string },
  b: { firstDay: string },
) => (a.firstDay < b.firstDay ? 1 : a.firstDay > b.firstDay ? -1 : 0);

/** A Leave year a result is of. */
export const leaveYear = z.object({
  year: z.number(),
  firstDay: z.string(),
  lastDay: z.string(),
});

/** The Leave year starting in `year`, between `bounds`, as a {@link leaveYear}. */
export const leaveYearOf = (year: number, bounds: LeaveYearBounds) => ({
  year,
  firstDay: bounds.start,
  lastDay: bounds.end,
});

/** A Balance: what's left of one Entitlement, and what took the rest. */
export const balanceFields = {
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
};

/** A Leave year's `balance` as {@link balanceFields}. */
export const balanceFieldsOf = ({
  type,
  unit,
  entitlement,
  taken,
  booked,
  awaiting,
  left,
}: Balance) => ({
  typeId: type.id,
  unit: unitWords[unit],
  entitlement: entitlement.days,
  taken,
  booked,
  awaiting,
  left,
});
