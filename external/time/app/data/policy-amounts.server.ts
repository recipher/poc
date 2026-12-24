/**
 * How the amounts a Policy's forms send are read and checked, by the unit
 * they're typed in, with what each says when it isn't one.
 */
import { z } from "zod";

import {
  countsEveryDay,
  mostAllowance,
  policyMessages as messages,
  type Unit,
} from "../lib/policies.ts";

/** A ticked checkbox, as a form sends it: present or not. */
export const ticked = z
  .string()
  .optional()
  .transform((value) => value !== undefined);

/** A number typed into a form, or nothing. */
export const typedNumber = z
  .string()
  .optional()
  .transform((value) =>
    value === undefined || value.trim() === "" ? undefined : Number(value),
  );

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
  countsEveryDay(unit)
    ? wholeIn(value, 0, mostAllowance)
    : unit === "hours"
      ? inMinutes(value)
      : inHalves(value);

/** What an Allowance in `unit` that isn't one says. */
export const amountMessage = (unit: Unit | undefined) =>
  unit === "weeks"
    ? messages.wholeWeeks
    : unit === "calendarDays"
      ? messages.wholeCalendarDays
      : unit === "hours"
        ? messages.allowanceHours
        : messages.allowance;
