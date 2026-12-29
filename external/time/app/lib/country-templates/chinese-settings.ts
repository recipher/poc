/**
 * What the templates of China's provinces, autonomous regions and
 * municipalities have in common: the shape their population and family
 * planning rules give a Type, and the sentences true of many. The figures
 * are each template's own. Pure and client-safe.
 */
import type { DayCount } from "../day-counts.ts";
import type { Deadline } from "../deadlines.ts";
import type { TypeSettings } from "../policies.ts";

const taken = { approval: true, backdating: "unlimited" } as const;

/** What the national rules add for a difficult birth, and for each child after the first. */
const nationalExtra = 15;

/** Whole weeks after a birth that hold all of `days`, both national extras and a week over. */
const weeksToTake = (days: number) =>
  Math.ceil((days + 2 * nationalExtra) / 7) + 1;

/**
 * Maternity leave in calendar days, the national 98 among them, and 15 more
 * for two children, unless `sameForSeveral`. The Window opens as China's own
 * template has it.
 */
export const maternityLeave = (
  days: number,
  {
    dayCount,
    sameForSeveral = false,
  }: { dayCount?: DayCount; sameForSeveral?: boolean } = {},
): TypeSettings => ({
  ...taken,
  counting: {
    per: "arrival",
    unit: "calendarDays",
    ...(dayCount && { dayCount }),
    allowance: days,
    allowanceForSeveral: sameForSeveral ? null : days + nationalExtra,
    window: {
      opensWeeksBefore: 9,
      closes: { count: weeksToTake(days), unit: "weeks" },
    },
    mostBlocks: null,
  },
});

/** Leave for the other parent, to take while the mother's `duringDays` last. */
export const paternityLeave = (
  days: number,
  unit: "days" | "calendarDays",
  duringDays: number,
  dayCount?: DayCount,
): TypeSettings => ({
  ...taken,
  counting: {
    per: "arrival",
    unit,
    ...(dayCount && { dayCount }),
    allowance: days,
    allowanceForSeveral: null,
    window: {
      opensWeeksBefore: 2,
      closes: { count: weeksToTake(duringDays), unit: "weeks" },
    },
    mostBlocks: null,
  },
});

/** The Deadline of the provinces that set one: a year from registering. */
export const withinAYear: Deadline = {
  by: "finish",
  count: 1,
  unit: "years",
};

/**
 * Marriage leave, the national 3 days among them. `withCheckUp` is the whole
 * for someone who had a medical check before marrying, where it's more.
 */
export const marriageLeave = (
  days: number,
  unit: "days" | "calendarDays",
  {
    withCheckUp,
    deadline = null,
    dayCount,
  }: {
    withCheckUp?: number;
    deadline?: Deadline | null;
    dayCount?: DayCount;
  } = {},
): TypeSettings => ({
  ...taken,
  counting: {
    per: "occasion",
    unit,
    ...(dayCount && { dayCount }),
    proRate: false,
    gives:
      withCheckUp === undefined
        ? { allowance: days, deadline, mostBlocks: null }
        : {
            cases: [
              {
                name: "Married after a premarital medical check",
                allowance: withCheckUp,
                deadline,
                mostBlocks: null,
              },
              {
                name: "Married without one",
                allowance: days,
                deadline,
                mostBlocks: null,
              },
            ],
          },
  },
});

/** Whose birth has the province's days. */
export const withinBirthRules =
  "Paternity leave, and Maternity leave past the national 98 days, are for a birth within the birth rules, in effect up to three children. Here every birth has them.";

/** For a Type whose rules give days without saying which. */
export const unitNotStated = (types: string) =>
  `The rules read don’t say whether ${types} counts rest days and Holidays. It’s in Working days here, which never gives less.`;

/** For Maternity leave whose rules give days without saying which. */
export const maternityUnitNotStated =
  "The rules read don’t say whether Holidays put the province’s Maternity leave back. Here they do, which never gives less. Rest days count, as in the national leave it lengthens.";

/** What a template leaves out for parents of a young child. */
export const childcareLeave =
  "Childcare leave, for each parent of a young child, isn’t one of the six Types a template sets, so it’s for each Worker, below.";

/** How to give what `childcareLeave` leaves out. */
export const giveChildcareLeave = (days: string) =>
  `Has a child under 3: the law gives them ${days} a year of childcare leave. Add a Type for it to this Policy, or agree it apart.`;

/** What the national rules add to Maternity leave, which a Region's replaces. */
export const nationalExtras = [
  "Has a difficult birth: add 15 calendar days to their Maternity leave with an Adjustment.",
  "Has three or more children at one birth: add 15 calendar days to their Maternity leave with an Adjustment for each after the second.",
] as const;
