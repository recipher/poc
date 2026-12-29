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
import { cutDownYearText } from "../lib/entitlement-text.ts";
import type { LeaveYearBounds, WorkerLeaveYear } from "../lib/leave-year.ts";
import { leaveYearName } from "../lib/leave-year-names.ts";
import { shownIn } from "../lib/policies.ts";
import type { OfferedType } from "../lib/time-off-forms.ts";
import { standingStates } from "../lib/time-off.ts";
import { countsEveryDay } from "../lib/unit-facts.ts";

/** What a Balance's figures count, in the model's words, by the unit its Type or Arrival counts in. */
export const unitWords = {
  days: "working days",
  hours: "minutes",
  weeks: "calendar days",
  calendarDays: "calendar days",
} as const;

/** Which calendar days an amount or Time off leaves out, where it leaves any out. */
export const notCountedField = {
  daysNotCounted: z
    .string()
    .optional()
    .describe(
      "Only in calendar days, where some of them don't count: which don't.",
    ),
};

/** What `counts` leaves out, as {@link notCountedField}: nothing but in calendar days. */
export const notCountedFieldOf = (counts: CountedIn) => {
  const dayCount = dayCountOf(counts);
  const daysNotCounted = dayCount && daysNotCountedText(dayCount);
  return daysNotCounted === undefined ? {} : { daysNotCounted };
};

/** Whether days are calendar days, each left out when they're Working days. */
export const calendarDaysFields = {
  inCalendarDays: z.literal(true).optional(),
  ...notCountedField,
};

/** `counts` as {@link calendarDaysFields}. */
export const calendarDaysFieldsOf = (counts: CountedIn) => ({
  ...(countsEveryDay(counts.unit) && { inCalendarDays: true as const }),
  ...notCountedFieldOf(counts),
});

/** {@link calendarDaysFields} on a Type, where no Balance or amount says it. */
export const typeInCalendarDaysFields = {
  ...calendarDaysFields,
  inCalendarDays: calendarDaysFields.inCalendarDays.describe(
    "Only on a Type with no Balance: its Time off counts in calendar days.",
  ),
};

/**
 * {@link typeInCalendarDaysFields} of the Type `offered`, if it's still
 * offered, given the Types with a Balance: nothing for one of those, or that
 * says what it `gives`.
 */
export const typeInCalendarDaysFieldsOf = (
  offered: OfferedType | undefined,
  withBalance: ReadonlySet<string>,
) =>
  offered?.unit === "calendarDays" &&
  !offered.occasion &&
  !withBalance.has(offered.id)
    ? calendarDaysFieldsOf(offered)
    : {};

/** What a result's row says of the days it counts, in any of the ways one does. */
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

/** The Leave year a Tool is asked for. */
export const yearAsked = z
  .number()
  .int()
  .min(1000)
  .max(9999)
  .optional()
  .describe(
    "The Leave year, by the calendar year it starts in, as `year` in `leaveYears` gives it. Leave out for the Leave year today falls in.",
  );

/** Orders Time off latest first, by its first day. */
export const latestFirst = (
  a: { firstDay: string },
  b: { firstDay: string },
) => (a.firstDay < b.firstDay ? 1 : a.firstDay > b.firstDay ? -1 : 0);

/** The dates of the Leave year a Balance is of, to find it in {@link leaveYears}. */
const leaveYearDates = z.object({ firstDay: z.string(), lastDay: z.string() });

const leaveYearDatesOf = ({ start, end }: LeaveYearBounds) => ({
  firstDay: start,
  lastDay: end,
});

/** The Leave years a result is of: one, or more where their start moved. */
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

/** `shown`, the Leave years a page shows, as {@link leaveYears}, to the Worker or `forApprover`. */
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

/** The sentence each Balance Tool's description gains of {@link leaveYears}. */
export const leaveYearsRule =
  "`leaveYears` lists the Leave years this is of, and a Balance's `leaveYear` says which of them it belongs to. Where there are two, give each its own Balance, never a total. Call a Leave year by its `name`, exactly as given. Asked why one is short or gives less, give its `cutDown`.";

/** What figures count, as {@link unitWords} says it. */
export const balanceUnit = z.enum(["working days", "minutes", "calendar days"]);

/** A Balance: what's left of one Entitlement, and what took the rest. */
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
    .describe("null for no fixed amount, or no limit but its Window."),
  taken: z.number(),
  booked: z.number(),
  awaiting: z.number().describe("Requested, awaiting a decision."),
  left: z
    .number()
    .nullable()
    .describe("Below nothing when over. null where `entitlement` is."),
};

/** A Leave year's `balance` as {@link balanceFields}. */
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
}: Balance) => {
  const shown = shownIn(unit);
  return {
    typeId: type.id,
    leaveYear: leaveYearDatesOf(bounds),
    unit: unitWords[unit],
    ...notCountedFieldOf({ unit, dayCount }),
    entitlement: shown(entitlement.days),
    taken,
    booked,
    awaiting,
    left: shown(left),
  };
};

/** What a Balance's description says of its figures, under Accrual too. */
export const balanceRule =
  "On a Balance for the Leave year, `entitlement` and `left` are for the whole of it. On a Type with `accrual`, `earned` is what's earned by today and `next` is the next share. Lead with what's left. Leave on a Type with `accrual` may go beyond what will have been earned by its last day: when asked about taking some, say so; that's allowed, with a warning on the request, and never refused.";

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
      "Each piece of Time off of the Type going beyond what will have been earned by its last day, all of them: allowed, with a warning.",
    ),
};

/**
 * The `note` sentence of a result with a Balance whose {@link accrualFields}
 * `accrual` still has a share to come: Leave asked for may go beyond it.
 */
export const accruingNote =
  "Leave on a Type with `accrual` is earned through the Leave year, so Leave asked for may go beyond what will have been earned by its last day. When asked about taking some, say so: that's allowed, with a warning on the request, and never refused.";

/** Whether some Balance's {@link accrualFields} `accrual` still has a share to come. */
export const accruing = (
  balances: readonly { accrual?: { next: unknown } }[],
) => balances.some(({ accrual }) => accrual?.next);

/** The `note` sentence of a result with some {@link accrualFields} `beyondEarned`. */
export const beyondEarnedNote =
  "Some Time off goes beyond what will have been earned by its last day: each is in its Balance's `beyondEarned`, with how much `more`. Say so: that's allowed, with a warning, and never refused.";

/**
 * `balance`'s {@link accrualFields} on `today`, of its Type's pieces of
 * `timeOff`, each linked by `linkOf`: none for an upfront Type, a closed
 * Leave year, or one after the Leaving date.
 */
export function accrualFieldsOf<Piece extends StandingPiece>(
  balance: Balance,
  today: string,
  timeOff: readonly Piece[],
  linkOf: (piece: Piece) => string,
): z.infer<z.ZodObject<typeof accrualFields>> {
  const accrual = accrualOf(balance, today);
  if (!accrual) return {};
  const shown = shownIn(balance.unit);
  const { earned, next, allYoursOn } = accrual;
  const beyondEarned = beyondEarnedOf(balance, timeOff, today).map((piece) => ({
    firstDay: piece.firstDay,
    lastDay: piece.lastDay,
    state: piece.state,
    more: piece.more,
    link: linkOf(piece),
  }));
  return {
    // `noneYet` says it where the Leave year gives nothing.
    ...(!balance.noneYet && {
      accrual: {
        earned: shown(earned),
        next: next && { on: next.on, amount: shown(next.amount) },
        ...(allYoursOn && { allYoursOn }),
      },
    }),
    ...(beyondEarned.length > 0 && { beyondEarned }),
  };
}

/**
 * The Types a Worker's Leave year names, in `types`' order: each of those
 * `offered` them, as their Effective Policy offers it, and any other the
 * result's Time off or Balances name by `named`, with how it's offered
 * them, or `undefined` for one they may no longer ask for.
 */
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

/**
 * Whether Time off starts in its first day's afternoon and ends in its
 * last day's morning, each left out when it doesn't: Leave's, as a Team
 * Tool gives it, and any Time off's, as `get_my_time_off` does.
 */
export const halves = {
  startsAfternoon: z.literal(true).optional(),
  endsMorning: z.literal(true).optional(),
};

/** `timeOff`'s {@link halves}. */
export const halvesOf = (timeOff: {
  startsAfternoon: boolean;
  endsMorning: boolean;
}) => ({
  ...(timeOff.startsAfternoon && { startsAfternoon: true as const }),
  ...(timeOff.endsMorning && { endsMorning: true as const }),
});
