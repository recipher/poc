/**
 * Requirements of a total (ADR 0099): how much of one a Worker's Standing
 * Time off comes to in a Leave year, and how it stands there, worked out
 * when read (ADR 0100). Those of a Block, and both on the card, are in
 * `requirements.ts`. Pure and client-safe: today is always an argument.
 */
import { blocksOf } from "./blocks.ts";
import {
  type AppliedLength,
  employedPartOf,
  type Judging,
  piecesWithin,
  type RequirementState,
  requirementStateText,
  standsAs,
} from "./judging.ts";
import { shownDays } from "./policies.ts";
import {
  daysAWeekOn,
  epsilon,
  isTotal,
  type RuleLength,
  ruleLengthText,
  ruleText,
  type TotalRequirement,
} from "./scheduling.ts";
import { type WorkingCalendar, workingDaysBetween } from "./working-days.ts";

/**
 * A Requirement of a total that applies in a Leave year: how it stands,
 * how much of `length` is booked and still to book there, exactly, both in
 * `length`'s unit, and the rest as a Requirement of a Block has it. One
 * partly booked is `notYetBooked` with some `booked`.
 */
export interface AppliedTotal extends AppliedLength {
  rule: TotalRequirement;
  state: RequirementState;
  booked: number;
  toBook: number;
  line: string;
}

/**
 * How much of a total is booked and still to book, as the pages say it, for
 * `ruleLengthText` to word: to two decimal places that add up to it as
 * shown, what's booked never rounded up, so that some is always still to
 * book. Asked only of a total not all booked.
 */
export function shownProgressOf({
  length: { amount, unit },
  booked,
}: Pick<AppliedTotal, "length" | "booked">): {
  booked: RuleLength;
  toBook: RuleLength;
} {
  const all = shownDays(amount);
  const shown = Math.min(
    Math.floor(booked * 100 + epsilon) / 100,
    shownDays(all - 0.01),
  );
  return {
    booked: { amount: shown, unit },
    toBook: { amount: shownDays(all - shown), unit },
  };
}

/** `shownProgressOf` a total some of which is booked, but not all. */
export const partlyBookedOf = (
  total: Pick<AppliedTotal, "length" | "booked" | "state">,
) =>
  total.state === "notYetBooked" && total.booked > 0
    ? shownProgressOf(total)
    : undefined;

/** The line of a total, as the card says it. */
function totalLineOf(total: Omit<AppliedTotal, "line">) {
  const shown = ruleText({ ...total.rule, length: total.length });
  const partly = partlyBookedOf(total);
  return partly
    ? `${shown}: ${ruleLengthText(partly.booked)} booked, ${partly.toBook.amount} still to book`
    : `${shown}: ${requirementStateText[total.state]}`;
}

/**
 * What a whole Working day `date` counts towards a total of `length`: in
 * weeks, its share of one by the Working pattern in force on it, a fifth
 * for a Worker working five days a week then; in days, a day.
 */
export const countsTowards = (
  { length }: Pick<AppliedTotal, "length">,
  calendar: WorkingCalendar,
  date: string,
) => (length.unit === "weeks" ? 1 / daysAWeekOn(calendar, date) : 1);

/**
 * The Requirement of a total in `rules` where it applies in the Leave year
 * `bounds`, and how it stands on `today`: every Working day of `pieces`,
 * one Type's Standing Time off, inside the Leave year counts, whatever it
 * uses, a Half day half, in weeks each as its share of one by the Working
 * pattern in force that day. Until the year ends it's booked once they come
 * to its length, not yet booked before; after, met or unmet.
 *
 * Its length is cut down where `employed` or `cutFrom` leaves only part of
 * the year (`employedPartOf`), one in weeks staying in weeks. It doesn't
 * apply where that comes to nothing, or to more than the Working days
 * employed do.
 */
export function totalRequirementOf({
  rules,
  pieces,
  calendar,
  bounds,
  cutFrom,
  employed,
  today,
}: Judging): AppliedTotal | undefined {
  const rule = rules.find(isTotal);
  const part = rule && employedPartOf({ calendar, bounds, cutFrom, employed });
  if (!part) return undefined;
  const lengths = part.lengthOf(rule);
  const { amount } = lengths.length;
  const counted = (days: readonly string[]) =>
    days.reduce((sum, day) => sum + countsTowards(lengths, calendar, day), 0);
  const holds = counted(workingDaysBetween(calendar, part.from, part.to));
  if (amount <= 0 || amount > holds + epsilon) return undefined;
  // Their Blocks, as those never cover a day twice.
  const booked = blocksOf(
    piecesWithin(pieces, bounds.start, bounds.end),
    calendar,
  ).reduce(
    (sum, { firstDay, lastDay, startsAfternoon, endsMorning }) =>
      sum +
      counted(workingDaysBetween(calendar, firstDay, lastDay)) -
      (startsAfternoon ? countsTowards(lengths, calendar, firstDay) / 2 : 0) -
      (endsMorning ? countsTowards(lengths, calendar, lastDay) / 2 : 0),
    0,
  );
  const enough = booked + epsilon >= amount;
  const ended = today > bounds.end;
  const applied = {
    rule,
    state: standsAs(enough, ended),
    ...lengths,
    booked: withoutNoise(booked),
    toBook: enough ? 0 : withoutNoise(amount - booked),
  };
  return { ...applied, line: totalLineOf(applied) };
}

/** A sum of shares without the noise adding them up leaves: 2.5, not 2.4999…. */
const withoutNoise = (sum: number) => Math.round(sum * 1e9) / 1e9;
