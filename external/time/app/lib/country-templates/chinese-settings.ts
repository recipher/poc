import type { DayCount } from "../day-counts.ts";
import type { Deadline } from "../deadlines.ts";
import type { TypeSettings } from "../policies.ts";

const taken = { approval: true, backdating: "unlimited" } as const;

/** What the national rules add for a difficult birth, and for each child after the first. */
const nationalExtra = 15;

/** Whole weeks after a birth that hold all of `days`, both national extras and a week over. */
const weeksToTake = (days: number) =>
  Math.ceil((days + 2 * nationalExtra) / 7) + 1;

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

export const withinAYear: Deadline = {
  by: "finish",
  count: 1,
  unit: "years",
};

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

export const withinBirthRules =
  "Paternity leave, and Maternity leave past the national 98 days, are for a birth within the birth rules, in effect up to three children. Here every birth has them.";

export const unitNotStated = (types: string) =>
  `The rules read don’t say whether ${types} counts rest days and Holidays. It’s in Working days here, which never gives less.`;

export const maternityUnitNotStated =
  "The rules read don’t say whether Holidays put the province’s Maternity leave back. Here they do, which never gives less. Rest days count, as in the national leave it lengthens.";

export const childcareLeave =
  "Childcare leave, for each parent of a young child, isn’t one of the six Types a template sets, so it’s for each Worker, below.";

export const giveChildcareLeave = (days: string) =>
  `Has a child under 3: the law gives them ${days} a year of childcare leave. Add a Type for it to this Policy, or agree it apart.`;

export const nationalExtras = [
  "Has a difficult birth: add 15 calendar days to their Maternity leave with an Adjustment.",
  "Has three or more children at one birth: add 15 calendar days to their Maternity leave with an Adjustment for each after the second.",
] as const;
