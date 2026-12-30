import { z } from "zod";

import {
  accrualOf,
  beyondEarnedOf,
  type StandingPiece,
} from "../lib/balance-rows.ts";
import type { Balance } from "../lib/balances.ts";
import {
  type CountedIn,
  dayCountOf,
  daysNotCountedText,
} from "../lib/day-counts.ts";
import { cutDownYearText, wholeToText } from "../lib/entitlement-text.ts";
import { expectedIn } from "../lib/expected-carry-over.ts";
import type { LeaveYearBounds, WorkerLeaveYear } from "../lib/leave-year.ts";
import { leaveYearName } from "../lib/leave-year-names.ts";
import { shownIn } from "../lib/policies.ts";
import type { OfferedType } from "../lib/time-off-forms.ts";
import { standingStates } from "../lib/time-off.ts";
import { countsEveryDay } from "../lib/unit-facts.ts";

export const unitWords = {
  days: "working days",
  hours: "minutes",
  weeks: "calendar days",
  calendarDays: "calendar days",
} as const;

export const notCountedField = {
  daysNotCounted: z
    .string()
    .optional()
    .describe(
      "Only in calendar days, where some of them don't count: which don't.",
    ),
};

export const notCountedFieldOf = (counts: CountedIn) => {
  const dayCount = dayCountOf(counts);
  const daysNotCounted = dayCount && daysNotCountedText(dayCount);
  return daysNotCounted === undefined ? {} : { daysNotCounted };
};

export const calendarDaysFields = {
  inCalendarDays: z.literal(true).optional(),
  ...notCountedField,
};

export const calendarDaysFieldsOf = (counts: CountedIn) => ({
  ...(countsEveryDay(counts.unit) && { inCalendarDays: true as const }),
  ...notCountedFieldOf(counts),
});

export const typeInCalendarDaysFields = {
  ...calendarDaysFields,
  inCalendarDays: calendarDaysFields.inCalendarDays.describe(
    "Only on a Type with no Balance: its Time off counts in calendar days.",
  ),
};

export const typeInCalendarDaysFieldsOf = (
  offered: OfferedType | undefined,
  withBalance: ReadonlySet<string>,
) =>
  offered?.unit === "calendarDays" &&
  !offered.occasion &&
  !withBalance.has(offered.id)
    ? calendarDaysFieldsOf(offered)
    : {};

interface CountedRow {
  unit?: string;
  inCalendarDays?: true;
  gives?: { unit: string };
}

/**
 * The `note` sentences of a result with a Balance, a Type or Time off in
 * calendar days among `rows`, the rows it lists. In no Tool's description,
 * which the model reads even where nothing is in calendar days.
 */
export const calendarDaysNote = (rows: readonly CountedRow[]) =>
  rows.some(
    ({ unit, inCalendarDays, gives }) =>
      inCalendarDays ||
      unit === unitWords.calendarDays ||
      gives?.unit === unitWords.calendarDays,
  ) &&
  "Say \"calendar days\", and which don't count (`daysNotCounted`): all others do, weekends too. Never convert them, add them to working days or write one number for both, even to say they can't be added.";

export const yearAsked = z
  .number()
  .int()
  .min(1000)
  .max(9999)
  .optional()
  .describe(
    "The Leave year, by the calendar year it starts in, as `year` in `leaveYears` gives it. Leave out for the Leave year today falls in.",
  );

export const latestFirst = (
  a: { firstDay: string },
  b: { firstDay: string },
) => (a.firstDay < b.firstDay ? 1 : a.firstDay > b.firstDay ? -1 : 0);

const leaveYearDates = z.object({ firstDay: z.string(), lastDay: z.string() });

const leaveYearDatesOf = ({ start, end }: LeaveYearBounds) => ({
  firstDay: start,
  lastDay: end,
});

export const leaveYears = z
  .array(
    leaveYearDates.extend({
      name: z.string().describe("What to call it."),
      year: z
        .number()
        .describe("What to ask for it by, as `year`: never call it this."),
      cutDown: z
        .string()
        .optional()
        .describe(
          "Only on one cut down when the Leave year's start moved: why, and why it gives only part of the Allowance.",
        ),
    }),
  )
  .describe(
    "The Leave years this is of, in date order: usually one, but two where the Leave year's start has moved.",
  );

export const leaveYearsShown = (
  shown: readonly WorkerLeaveYear[],
  { forApprover }: { forApprover: boolean },
): z.infer<typeof leaveYears> =>
  shown.map(({ year, bounds, cutFrom }) => ({
    name: leaveYearName(bounds),
    year,
    ...leaveYearDatesOf(bounds),
    ...(cutFrom && { cutDown: cutDownYearText(bounds.start, forApprover) }),
  }));

export const leaveYearsRule =
  "`leaveYears` lists the Leave years this is of, and a Balance's `leaveYear` says which of them it belongs to. Where there are two, give each its own Balance, never a total. Call a Leave year by its `name`, exactly as given. Asked why one is short or gives less, give its `cutDown`.";

export const balanceUnit = z.enum(["working days", "minutes", "calendar days"]);

export const balanceFields = {
  typeId: z.string(),
  leaveYear: leaveYearDates
    .optional()
    .describe(
      "The Leave year it's for, one of `leaveYears`. Left out where it isn't for a Leave year.",
    ),
  unit: balanceUnit.describe("What every figure of this Balance counts."),
  ...notCountedField,
  entitlement: z
    .number()
    .nullable()
    .describe(
      "null for no fixed amount, no limit but its Window, or with `notKnownUntil`.",
    ),
  taken: z.number(),
  booked: z.number(),
  awaiting: z.number().describe("Requested, awaiting a decision."),
  left: z
    .number()
    .nullable()
    .describe("Below nothing when over. null where `entitlement` is."),
  expected: z
    .object({ days: z.number(), carriedFrom: leaveYearDates })
    .optional()
    .describe(
      "Only on the next Leave year of a Type taken from the year after it's earned: what of `entitlement`, in its unit, is only expected to carry over, and from which Leave year. Below nothing for a deficit.",
    ),
  notKnownUntil: z
    .string()
    .optional()
    .describe(
      "Only on a Leave year after the next of such a Type: the first day what it has can be known.",
    ),
  givenWhole: z
    .string()
    .optional()
    .describe(
      "Only on the Leave year they leave in, where their Policy gives leavers the whole of it: why their Leaving date doesn't cut it down.",
    ),
};

export const balanceFieldsOf = ({
  type,
  bounds,
  unit,
  dayCount,
  entitlement,
  taken,
  booked,
  awaiting,
  left,
  noneYet,
  notKnownUntil,
}: Balance) => {
  const shown = shownIn(unit);
  const expected = expectedIn(entitlement);
  // `noneYet` says it where nothing is theirs until later still.
  const unknown = notKnownUntil !== undefined && !noneYet;
  const givenWhole = wholeToText(entitlement);
  return {
    typeId: type.id,
    leaveYear: leaveYearDatesOf(bounds),
    unit: unitWords[unit],
    ...notCountedFieldOf({ unit, dayCount }),
    entitlement: unknown ? null : shown(entitlement.days),
    taken,
    booked,
    awaiting,
    left: unknown ? null : shown(left),
    ...(expected && {
      expected: {
        days: shown(expected.days),
        carriedFrom: leaveYearDatesOf(expected.leftIn),
      },
    }),
    ...(unknown && { notKnownUntil }),
    ...(givenWhole !== undefined && { givenWhole }),
  };
};

export const balanceRule =
  "On a Balance for the Leave year, `entitlement` and `left` are for the whole of it. On a Type with `accrual`, `earned` is what's earned by today and `next` is the next share. Lead with what's left. Leave on a Type with `accrual` may go beyond what will have been earned by its last day: when asked about taking some, say so; that's allowed, with a warning on the request, and never refused. On one with `forNextYear`, what this Leave year earns can be taken only from the next: `left` is all they can use now, so say what's earned for the next apart, never added to it.";

/**
 * A Balance's Accrual, as its card shows it (ADR 0098): only on a Type on
 * Accrual, in an open or a future Leave year.
 */
export const accrualFields = {
  accrual: z
    .object({
      earned: z
        .number()
        .describe("Earned by today, of `entitlement`: 0 in a future year."),
      next: z
        .object({ on: z.string(), amount: z.number() })
        .nullable()
        .describe(
          "The next share and the day it lands. null once the last has.",
        ),
      allYoursOn: z
        .string()
        .optional()
        .describe(
          "Only during a Waiting period: the first day after it, when all of `next` is the Worker's.",
        ),
    })
    .optional()
    .describe("Only on a Type on Accrual, in an open or future Leave year."),
  beyondEarned: z
    .array(
      z.object({
        firstDay: z.string(),
        lastDay: z.string(),
        state: z.enum(standingStates),
        more: z
          .number()
          .describe("How much more than will have been earned by `lastDay`."),
        link: z.string(),
      }),
    )
    .optional()
    .describe(
      "Each piece of Time off of the Type going beyond what will have been earned by its last day, or with `forNextYear`, what can be taken by then, all of them: allowed, with a warning.",
    ),
  forNextYear: z
    .object({
      earned: z.number().describe("Earned by today, of `wholeYear`."),
      wholeYear: z.number(),
      next: z
        .object({ on: z.string(), amount: z.number() })
        .nullable()
        .describe(
          "The next share and the day it's earned. null once the last has been.",
        ),
      usableFrom: z
        .string()
        .describe(
          "The first day any of it can be used: in the next Leave year, or their Leaving date where they leave before it.",
        ),
      usedEarly: z
        .number()
        .optional()
        .describe(
          "Leave beyond what they can use now, which comes off what passes to the next Leave year.",
        ),
    })
    .optional()
    .describe(
      "Only on a Type taken from the Leave year after the one it's earned in: what this one earns, not in `entitlement` or `left`.",
    ),
};

export const forNextYearNote =
  "What a Balance with `forNextYear` earns this Leave year can't be used until `forNextYear.usableFrom`: `left` is what they can use now. Give the two apart, never a total. Leave can still be asked for early, with a warning, never refused.";

export const expectedNote =
  "What a Balance with `expected` has rests on what this Leave year is expected to carry over: say it's expected, and may change until that year ends. Of one with `notKnownUntil`, say it can't be known until then, never that there's none.";

export const accruingNote =
  "Leave on a Type with `accrual` is earned through the Leave year, so Leave asked for may go beyond what will have been earned by its last day. When asked about taking some, say so: that's allowed, with a warning on the request, and never refused.";

export const accruing = (
  balances: readonly { accrual?: { next: unknown } }[],
) => balances.some(({ accrual }) => accrual?.next);

export const beyondEarnedNote =
  "Some Time off goes beyond what will have been earned by its last day, or beyond what can be taken by then: each is in its Balance's `beyondEarned`, with how much `more`. Say so: that's allowed, with a warning, and never refused.";

export function accrualFieldsOf<Piece extends StandingPiece>(
  balance: Balance,
  today: string,
  timeOff: readonly Piece[],
  linkOf: (piece: Piece) => string,
): z.infer<z.ZodObject<typeof accrualFields>> {
  const accrual = accrualOf(balance, today);
  const { forNextYear } = balance;
  if (!accrual && !forNextYear) return {};
  const shown = shownIn(balance.unit);
  const toCome = forNextYear?.shares?.find(
    ({ on, amount }) => on > today && amount > 0,
  );
  const beyondEarned = beyondEarnedOf(balance, timeOff, today).map((piece) => ({
    firstDay: piece.firstDay,
    lastDay: piece.lastDay,
    state: piece.state,
    more: piece.more,
    link: linkOf(piece),
  }));
  return {
    // `noneYet` says it where the Leave year gives nothing.
    ...(accrual &&
      !balance.noneYet && {
        accrual: {
          earned: shown(accrual.earned),
          next: accrual.next && {
            on: accrual.next.on,
            amount: shown(accrual.next.amount),
          },
          ...(accrual.allYoursOn && { allYoursOn: accrual.allYoursOn }),
        },
      }),
    ...(beyondEarned.length > 0 && { beyondEarned }),
    ...(forNextYear && {
      forNextYear: {
        earned: shown(forNextYear.earned),
        wholeYear: shown(forNextYear.days),
        next: toCome ? { on: toCome.on, amount: shown(toCome.amount) } : null,
        usableFrom: forNextYear.usableFrom,
        ...(forNextYear.early > 0 && { usedEarly: shown(forNextYear.early) }),
      },
    }),
  };
}

export function typesShown<
  Type extends { id: string },
  Offered extends { id: string },
>(
  types: readonly Type[],
  offered: readonly Offered[],
  named: Iterable<string>,
) {
  const offeredById = new Map(offered.map((type) => [type.id, type]));
  const shown = new Set([...offeredById.keys(), ...named]);
  return types
    .filter(({ id }) => shown.has(id))
    .map((type) => ({ type, offered: offeredById.get(type.id) }));
}

export const halves = {
  startsAfternoon: z.literal(true).optional(),
  endsMorning: z.literal(true).optional(),
};

export const halvesOf = (timeOff: {
  startsAfternoon: boolean;
  endsMorning: boolean;
}) => ({
  ...(timeOff.startsAfternoon && { startsAfternoon: true as const }),
  ...(timeOff.endsMorning && { endsMorning: true as const }),
});
