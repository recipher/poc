/**
 * The units a Type counts in (ADR 0086): days, each Working day costing 1
 * and a Half day 0.5; hours, each Working day costing its length and a
 * Half day half of it, amounts held in whole minutes; only for a Type
 * counted per Arrival or per Occasion, weeks, where every calendar day
 * counts and seven make a week (ADR 0084); or calendar days, where every
 * day its Day count doesn't leave out counts one (ADR 0119).
 */
export const units = ["days", "hours", "weeks", "calendarDays"] as const;

export type Unit = (typeof units)[number];

/**
 * What `cases` makes of `unit`: one case for each it may be, so a new unit
 * fails the typecheck wherever it isn't handled. Use it, or a fact below,
 * rather than asking whether a unit is hours and taking any other for
 * Working days.
 */
export const byUnit = <U extends Unit, R>(
  unit: U,
  cases: { [K in U]: () => R },
): R => cases[unit]();

const everyDay = {
  days: false,
  hours: false,
  weeks: true,
  calendarDays: true,
} as const satisfies Record<Unit, boolean>;

type EveryDayUnit = {
  [U in Unit]: (typeof everyDay)[U] extends true ? U : never;
}[Unit];

/**
 * Whether days count in `unit` whether they're Working days or not, every
 * one but those a Day count leaves out in calendar days (ADR 0119): so it
 * has no Half days, is never pro-rated, no change of a Worker's Working
 * pattern Recounts it, and it's never added to Working days.
 */
export const countsEveryDay = (
  unit: Unit | null | undefined,
): unit is EveryDayUnit => unit != null && everyDay[unit];

const heldIn = {
  days: "number",
  hours: "minutes",
  weeks: "number",
  calendarDays: "number",
} as const satisfies Record<Unit, "number" | "minutes">;

type MinutesUnit = {
  [U in Unit]: (typeof heldIn)[U] extends "minutes" ? U : never;
}[Unit];

export const heldInMinutes = (
  unit: Unit | null | undefined,
): unit is MinutesUnit => unit != null && heldIn[unit] === "minutes";

export const countedPerUnit = (unit: Unit) =>
  ({ days: 1, hours: 1, weeks: 7, calendarDays: 1 })[unit];

export const partsOfOne = (unit: Unit) =>
  ({ days: 2, hours: 1, weeks: 1, calendarDays: 1 })[unit];

/**
 * `amount` in `unit`, rounded up to the smallest part it's kept in, a hair
 * under a part taken as it, so a ratio's float error never adds one.
 */
export const roundedUpIn = (unit: Unit, amount: number) => {
  const parts = partsOfOne(unit);
  // Never the −0 a little below nothing rounds up to.
  return Math.ceil(amount * parts - 1e-9) / parts || 0;
};
