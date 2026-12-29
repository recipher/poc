/**
 * An amount restated in another unit, as the Policy dialogs suggest it
 * where a unit changes. Pure and client-safe.
 */
import { daysText, hoursText } from "./policies.ts";
import { byUnit, type Unit } from "./unit-facts.ts";

/**
 * An amount in `from` restated in `to`, at a Standard day of `standardDay`
 * minutes and five Working days a week, rounded up in the Worker's
 * favour: to a whole minute in hours, a half day in days, a whole week.
 */
export function convertedAmount(
  amount: number,
  from: Unit,
  to: Unit,
  standardDay: number,
) {
  const minutes = byUnit(from, {
    days: () => amount * standardDay,
    hours: () => amount,
    weeks: () => amount * 5 * standardDay,
    calendarDays: () => (amount * 5 * standardDay) / 7,
  });
  return byUnit(to, {
    days: () => Math.ceil((minutes / standardDay) * 2) / 2,
    hours: () => Math.ceil(minutes),
    weeks: () => Math.ceil(minutes / (5 * standardDay)),
    calendarDays: () => Math.ceil((minutes * 7) / (5 * standardDay)),
  });
}

/**
 * How `convertedAmount` restated an amount, in words: "25 days × 7h 30m",
 * "187h 30m ÷ 7h 30m, rounded up to a half day", "at 7h 30m a day".
 */
export function conversionText(
  amount: number,
  from: Unit,
  to: Unit,
  standardDay: number,
) {
  if (from === "days" && to === "hours") {
    return `${daysText(amount)} × ${hoursText(standardDay)}`;
  }
  if (from === "hours" && to === "days") {
    return `${hoursText(amount)} ÷ ${hoursText(standardDay)}, rounded up to a half day`;
  }
  if (from === "calendarDays" || to === "calendarDays") {
    if (from === "weeks" || to === "weeks") {
      return "seven calendar days to a week";
    }
    const inHours = from === "hours" || to === "hours";
    return `at five Working days in seven${inHours ? `, ${hoursText(standardDay)} a day` : ""}`;
  }
  return `at ${hoursText(standardDay)} a day`;
}
