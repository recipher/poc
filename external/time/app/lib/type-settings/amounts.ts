import { mostAllowance, policyMessages as messages } from "../policies.ts";
import { byUnit, heldInMinutes, type Unit } from "../unit-facts.ts";

export const inHalves = (value: number | undefined, most = mostAllowance) =>
  value !== undefined &&
  Number.isInteger(value * 2) &&
  value >= 0 &&
  value <= most;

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

const mostMinutes = mostAllowance * 24 * 60;

export const inMinutes = (value: number | undefined, least = 0) =>
  value !== undefined &&
  Number.isInteger(value) &&
  value >= least &&
  value <= mostMinutes;

export const wholeIn = (
  value: number | undefined,
  least: number,
  most: number,
) =>
  value !== undefined &&
  Number.isInteger(value) &&
  value >= least &&
  value <= most;

export const isAmount = (value: number | undefined, unit: Unit | undefined) =>
  byUnit(unit ?? "days", {
    days: () => inHalves(value),
    hours: () => inMinutes(value),
    weeks: () => wholeIn(value, 0, mostAllowance),
    calendarDays: () => wholeIn(value, 0, mostAllowance),
  });

export const amountMessage = (unit: Unit | undefined) =>
  ({
    days: messages.allowance,
    hours: messages.allowanceHours,
    weeks: messages.wholeWeeks,
    calendarDays: messages.wholeCalendarDays,
  })[unit ?? "days"];

export const storedAmount = (unit: Unit, value: number | null) =>
  heldInMinutes(unit)
    ? { days: null, minutes: value }
    : { days: value === null ? null : String(value), minutes: null };

export const amountRead = (
  unit: Unit,
  days: string | null,
  minutes: number | null,
) => (heldInMinutes(unit) ? minutes : days === null ? null : Number(days));

export const numberOrNull = (value: unknown) =>
  value === null ? null : Number(value);
