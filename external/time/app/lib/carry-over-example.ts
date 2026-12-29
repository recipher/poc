/**
 * What a carry-over rule does, by example, as the Type dialog says it
 * (ADR 0088). Pure and client-safe.
 */
import {
  amountText,
  calendarDaysText,
  capAmount,
  type CarryOverRule,
  daysText,
  figureText,
  fillingOrderOf,
  hoursText,
  type LeaveYearUnit,
} from "./policies.ts";
import { monthsText } from "./days.ts";
import { byUnit } from "./unit-facts.ts";

export function carryOverExample(rule: CarryOverRule, unit: LeaveYearUnit) {
  const { deficitCarries } = rule;
  const [{ cap }] = rule.tiers;
  const some = (count: number) =>
    byUnit(unit, {
      days: () => count,
      hours: () => count * 60,
      calendarDays: () => count,
    });
  const left = some(7);
  const over = some(2);
  const amount = (value: number) => figureText(value, unit);
  const lasting = (months: number | null) =>
    months === null ? "" : `to use in its first ${monthsText(months)}`;
  let remaining = left;
  const takes = fillingOrderOf(rule)
    .map(({ cap: tierCap, expiryMonths }) => {
      const carried = Math.min(remaining, capAmount(tierCap));
      remaining -= carried;
      return { carried, expiryMonths };
    })
    .filter(({ carried }, index) => index === 0 || carried > 0);
  const [first, second] = takes;
  const firstTaken = `${amount(first!.carried)} into the next`;
  const taken = second
    ? `${firstTaken} ${lasting(first!.expiryMonths) || "for good"}, and ${amount(second.carried)} ${lasting(second.expiryMonths) || "for good"}`
    : `${firstTaken}${first!.expiryMonths === null ? "" : `, ${lasting(first!.expiryMonths)}`}`;
  const unused =
    cap === null
      ? `A Worker with ${amountText(left, unit)} left when the Leave year ends loses them all.`
      : `A Worker with ${amountText(left, unit)} left when the Leave year ends takes ${taken}${
          remaining > 0 ? `; ${amountText(remaining, unit)} lapse` : ""
        }.`;
  return `${unused} One who is ${amountText(over, unit)} over starts the next ${
    deficitCarries
      ? `${byUnit(unit, { days: () => daysText(over), hours: () => hoursText(over), calendarDays: () => calendarDaysText(over) })} down`
      : "afresh"
  }.`;
}
