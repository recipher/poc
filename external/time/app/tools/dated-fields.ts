import { z } from "zod";

import { deadlineKinds, lengthText } from "../lib/deadlines.ts";
import {
  occasionYetToMake,
  occasionAllowanceOf,
  occasionFiguresOf,
  type OccasionWorkerToday,
} from "../lib/occasion-figures.ts";
import type { FixedOccasionSetting, OccasionShown } from "../lib/occasions.ts";
import {
  balanceUnit,
  notCountedField,
  notCountedFieldOf,
  unitWords,
} from "./leave-year-fields.ts";
import { listOf, shortName } from "./lists.ts";

/*
 * What `get_my_time_off` says of Types counted per Occasion (ADR 0103):
 * each Occasion by its date, never by its Case, and on the Type what the
 * Worker's Policy gives. Named and described without either word, as the
 * model repeats what it reads.
 */

/** What a Balance for an Occasion has beside its figures. */
export const datedFields = {
  dated: z
    .string()
    .optional()
    .describe(
      "Only on a Balance for one thing, not for the Leave year: the day that thing happens or began.",
    ),
  deadline: z
    .object({
      by: z
        .enum(deadlineKinds)
        .describe("Whether `lastDay` is the last to start it, or finish it."),
      lastDay: z.string(),
      passed: z.boolean(),
    })
    .optional(),
  takesNoMore: z
    .literal(true)
    .optional()
    .describe("No more can be taken of it, whatever `left` says."),
  link: z
    .string()
    .optional()
    .describe("Only with `dated`: the page that says what it's for."),
};

/** What a Type gives each time something happens, as its Policy says. */
export const givesField = {
  gives: z
    .object({
      unit: balanceUnit.describe("What each `amount` counts."),
      ...notCountedField,
      proRated: z
        .literal(true)
        .optional()
        .describe("Each `amount` is pro-rated by today's Working pattern."),
      ...listOf(
        z.object({
          for: z
            .string()
            .optional()
            .describe("Left out where it's the same whatever happened."),
          amount: z.number().nullable().describe("null for no fixed amount."),
          deadline: z
            .object({
              by: z.enum(deadlineKinds),
              within: z.string().describe("From the day it happens or began."),
            })
            .optional(),
        }),
      ).shape,
    })
    .optional()
    .describe(
      "Only on a Type that gives a fresh amount each time something happens: what for, and how much.",
    ),
};

/** What {@link givesField} holds, on a Type that has it. */
export type Gives = NonNullable<
  z.infer<z.ZodObject<typeof givesField>>["gives"]
>;

/** What the description says of {@link datedFields} and {@link givesField}. */
export const datedRule = [
  "A Balance with `dated` is for one thing that happened, or will, on that date, and not for the Leave year. Give each by itself, never added to another, and tell it by its date, as in \"the one dated 2 November\". `entitlement` null means no fixed amount. Being over, or past its `deadline`, is allowed and never refused. What it's for isn't returned: its `link` opens the page that says.",
  "Time off with `dated` counts against the Balance of its Type with that date.",
  "A Type with `gives` gives a fresh amount each time something happens. Asked how much they'd get for something, answer from its `items`; where `total` is more than they hold, the rest are in My time off.",
  "Never ask what leave is for or guess it, and never say which of a Type's `items` a Balance or Time off is for.",
].join(" ");

/** Whether more can still be taken for something with `figures`, in time. */
const canTakeMore = ({
  left,
  deadline,
  takesNoMore,
}: ReturnType<typeof occasionFiguresOf>) =>
  !takesNoMore && !deadline?.passed && (left === null || left > 0);

/**
 * The Balances of `occasions` for the Leave year from `bounds.start` to
 * `bounds.end`, latest date first, each linked by `linkOf` its date: those
 * whose date or any Standing Time off falls in it and, where it holds
 * today, any more can still be taken of, so one from just before it is
 * found. None for one with no Standing Time off.
 */
export function datedBalancesOf(
  occasions: readonly OccasionShown[],
  bounds: { start: string; end: string },
  by: OccasionWorkerToday,
  linkOf: (date: string) => string,
) {
  const isIn = (first: string, last: string) =>
    first <= bounds.end && last >= bounds.start;
  const holdsToday = isIn(by.today, by.today);
  return occasions
    .filter(({ standing }) => standing.length > 0)
    .map((occasion) => ({
      occasion,
      figures: occasionFiguresOf(occasion, by),
    }))
    .filter(
      ({ occasion: { date, standing }, figures }) =>
        isIn(date, date) ||
        standing.some(({ firstDay, lastDay }) => isIn(firstDay, lastDay)) ||
        (holdsToday && canTakeMore(figures)),
    )
    .sort((a, b) => (a.occasion.date < b.occasion.date ? 1 : -1))
    .map(({ occasion: { typeId, date, setting }, figures }) => ({
      typeId,
      dated: date,
      unit: unitWords[figures.unit],
      ...notCountedFieldOf(setting),
      entitlement: figures.entitlement,
      taken: figures.taken,
      booked: figures.booked,
      awaiting: figures.awaiting,
      left: figures.left,
      ...(figures.deadline && { deadline: figures.deadline }),
      ...(figures.takesNoMore && { takesNoMore: true as const }),
      link: linkOf(date),
    }));
}

/**
 * What each of `settings`, a Type's, would give the Worker `by` describes
 * for something that happened today.
 */
export function givesOf(
  settings: readonly FixedOccasionSetting[],
  by: OccasionWorkerToday,
): Gives {
  // Each of a Type's has its one Unit, and there's always at least one.
  const { unit, proRate } = settings[0]!;
  return {
    unit: unitWords[unit],
    ...notCountedFieldOf(settings[0]!),
    ...(proRate && { proRated: true as const }),
    total: settings.length,
    items: settings.map((setting) => {
      const { caseName, gives } = setting;
      return {
        ...(caseName !== undefined && { for: shortName(caseName) }),
        amount: occasionAllowanceOf(occasionYetToMake(by.today, setting), by),
        ...(gives.deadline && {
          deadline: {
            by: gives.deadline.by,
            within: lengthText(gives.deadline),
          },
        }),
      };
    }),
  };
}
