import { listSize, resultBytes, resultLimitBytes } from "@poc/tools";
import { z } from "zod";

import { deadlineKinds, lengthText } from "../lib/deadlines.ts";
import {
  freshOccasion,
  occasionAllowanceOf,
  occasionFiguresOf,
  type OccasionWorkerToday,
} from "../lib/occasion-figures.ts";
import type { FixedOccasionSetting, OccasionShown } from "../lib/occasions.ts";
import { balanceUnit, unitWords } from "./leave-year-fields.ts";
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

type Gives = NonNullable<z.infer<z.ZodObject<typeof givesField>>["gives"]>;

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
    .map(({ occasion: { typeId, date }, figures }) => ({
      typeId,
      dated: date,
      unit: unitWords[figures.unit],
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
    ...(proRate && { proRated: true as const }),
    total: settings.length,
    items: settings.map((setting) => {
      const { caseName, gives } = setting;
      return {
        ...(caseName !== undefined && { for: shortName(caseName) }),
        amount: occasionAllowanceOf(freshOccasion(by.today, setting), by),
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

/** The `note` sentence of a result that lists `listed` of `total` Balances. */
const balancesCutNote = (listed: number, total: number) =>
  `Only ${listed} of the ${total} Balances are listed: the rest are in My time off.`;

/** A result as `fitted` cuts it. */
interface Fitting {
  note?: string;
  types: { items: { gives?: Gives }[] };
  balances: { total: number; items: unknown[] };
}

/**
 * `result` cut to what a result may be (`resultLimitBytes`), as a Worker may
 * have any number of dated Balances, and a Policy may give for any number of
 * things. First the last Balances go, the oldest dated, until the rest fits,
 * its `note` saying how many are listed. Then each Type's `gives` has as
 * many of its first `listSize` items as there's room for, shared out one of
 * each Type at a time, so a long list leaves room for the others. Each
 * list's `total` stays whole.
 */
export function fitted<Result extends Fitting>(result: Result): Result {
  const types = result.types.items.map((type) =>
    type.gives ? { ...type, gives: { ...type.gives, items: [] } } : type,
  );
  const { total } = result.balances;
  const withBalances = (count: number): Result => ({
    ...result,
    ...(count < total && {
      note: [result.note, balancesCutNote(count, total)]
        .filter((sentence) => sentence !== undefined)
        .join(" "),
    }),
    types: { ...result.types, items: types },
    balances: { total, items: result.balances.items.slice(0, count) },
  });
  let count = result.balances.items.length;
  let cut = withBalances(count);
  while (count > 0 && resultBytes(cut) >= resultLimitBytes) {
    count -= 1;
    cut = withBalances(count);
  }

  let used = resultBytes(cut);
  const lists = result.types.items.flatMap(({ gives }, index) =>
    gives ? [{ all: gives.items, kept: types[index]!.gives!.items }] : [],
  );
  for (let index = 0; index < listSize; index++) {
    for (const { all, kept } of lists) {
      const item = all[index];
      // In order, so nothing after one that didn't fit.
      if (!item || kept.length < index) continue;
      const bytes = resultBytes(item) + 1;
      if (used + bytes >= resultLimitBytes) continue;
      used += bytes;
      kept.push(item);
    }
  }
  return cut;
}
