/**
 * Which amounts a Policy's forms take, by the unit they're typed in, and
 * what each says when it isn't one. Client-safe.
 */
import { mostAllowance, policyMessages as messages } from "../policies.ts";
import { byUnit, heldInMinutes, type Unit } from "../unit-facts.ts";

/** Whether `value` is a whole or half number from 0 to `most`. */
export const inHalves = (value: number | undefined, most = mostAllowance) =>
  value !== undefined &&
  Number.isInteger(value * 2) &&
  value >= 0 &&
  value <= most;

/**
 * Hours and minutes typed as whole minutes: whole hours and 0 to 59
 * minutes, either blank as none; nothing when both are blank; `NaN` when
 * either isn't whole or in range.
 */
export function minutesTyped(
  hours: number | undefined,
  minutes: number | undefined,
) {
  if (hours === undefined && minutes === undefined) return undefined;
  const h = hours ?? 0;
  const m = minutes ?? 0;
  return Number.isInteger(h) &&
    Number.isInteger(m) &&
    h >= 0 &&
    m >= 0 &&
    m < 60
    ? h * 60 + m
    : Number.NaN;
}

/** The most minutes an amount in hours may be: the largest Allowance's days of 24h. */
const mostMinutes = mostAllowance * 24 * 60;

/** Whether `value` is whole minutes from `least` to the most an amount may be. */
export const inMinutes = (value: number | undefined, least = 0) =>
  value !== undefined &&
  Number.isInteger(value) &&
  value >= least &&
  value <= mostMinutes;

/** Whether `value` is a whole number from `least` to `most`. */
export const wholeIn = (
  value: number | undefined,
  least: number,
  most: number,
) =>
  value !== undefined &&
  Number.isInteger(value) &&
  value >= least &&
  value <= most;

/** Whether `value` is an Allowance in `unit`: whole weeks, calendar days or minutes, or half days. */
export const isAmount = (value: number | undefined, unit: Unit | undefined) =>
  byUnit(unit ?? "days", {
    days: () => inHalves(value),
    hours: () => inMinutes(value),
    weeks: () => wholeIn(value, 0, mostAllowance),
    calendarDays: () => wholeIn(value, 0, mostAllowance),
  });

/** What an Allowance in `unit` that isn't one says. */
export const amountMessage = (unit: Unit | undefined) =>
  ({
    days: messages.allowance,
    hours: messages.allowanceHours,
    weeks: messages.wholeWeeks,
    calendarDays: messages.wholeCalendarDays,
  })[unit ?? "days"];

/** An amount as a pair of columns holds it: whole minutes in hours, else `numeric` days. */
export const storedAmount = (unit: Unit, value: number | null) =>
  heldInMinutes(unit)
    ? { days: null, minutes: value }
    : { days: value === null ? null : String(value), minutes: null };

/** An amount in `unit` read back from its pair of columns. */
export const amountRead = (
  unit: Unit,
  days: string | null,
  minutes: number | null,
) => (heldInMinutes(unit) ? minutes : days === null ? null : Number(days));

/** A number a Change holds, or `null`. */
export const numberOrNull = (value: unknown) =>
  value === null ? null : Number(value);
