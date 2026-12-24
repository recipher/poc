/**
 * An amount restated in another unit, as the Policy dialogs suggest it
 * where a unit changes. Pure and client-safe.
 */
import { daysText, hoursText, type Unit } from "./policies.ts";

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
  const minutes =
    from === "hours"
      ? amount
      : from === "days"
        ? amount * standardDay
        : amount * 5 * standardDay;
  if (to === "hours") return Math.ceil(minutes);
  if (to === "days") return Math.ceil((minutes / standardDay) * 2) / 2;
  return Math.ceil(minutes / (5 * standardDay));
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
  return `at ${hoursText(standardDay)} a day`;
}
