/**
 * The shapes more than one Country's Regions' laws give a Type, and what's
 * said of them.
 * What only one Country's have is in a module
 * of its own, such as `us-state-leave.ts` or `indian-settings.ts`. Pure and client-safe.
 */
import type { Deadline } from "../deadlines.ts";
import {
  type CarryOverRule,
  noCarryOver,
  type TypeSettings,
  type WaitingPeriodSetting,
  type WindowSetting,
} from "../policies.ts";

/** Given whole to everyone at the start of each Leave year, however much of it they work. */
export const wholeEachYear = ({
  unit,
  allowance,
  steps = [],
  approval = false,
  waitingPeriod,
  carryOver = noCarryOver,
}: {
  unit: "days" | "hours";
  /** In Working days, or in minutes where `unit` is hours. */
  allowance: number;
  steps?: { months: number; allowance: number }[];
  approval?: boolean;
  waitingPeriod: WaitingPeriodSetting;
  carryOver?: CarryOverRule;
}): TypeSettings => ({
  approval,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    unit,
    allowance,
    ...(steps.length > 0 && { steps: { countFrom: "reachedIn", list: steps } }),
    proRate: false,
    wholeFirstYear: true,
    accrual: "upfront",
    waitingPeriod,
    carryOver,
  },
});

/**
 * So many weeks for each birth or placement, in its Window: until the child
 * has been there a year, unless the law says when it `closes`.
 */
export const weeksForAChild = (
  allowance: number,
  opensWeeksBefore: number,
  closes: WindowSetting["closes"] = { count: 1, unit: "years" },
): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "arrival",
    unit: "weeks",
    allowance,
    allowanceForSeveral: null,
    window: { opensWeeksBefore, closes },
    mostBlocks: null,
  },
});

/** So many of `unit` for each Occasion, by Case, with no Deadline but where one says. */
export const byCase = (
  unit: "days" | "weeks",
  cases: {
    name: string;
    allowance: number;
    deadline?: Deadline;
    mostBlocks?: number;
  }[],
): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "occasion",
    unit,
    proRate: false,
    gives: {
      cases: cases.map(({ deadline = null, mostBlocks = null, ...one }) => ({
        ...one,
        deadline,
        mostBlocks,
      })),
    },
  },
});

const them = (types: string) => (types.includes(" and ") ? "them" : "it");

/** What a leaver loses of `types`, days the law gives whole each year. */
export const yearsDaysCut = (types: string) =>
  `The law gives the year’s ${types} whole. Time cuts ${them(types)} to a share for someone who leaves part-way through a Leave year.`;

/** How to give a leaver back what `yearsDaysCut` says they lose. */
export const leavesWithDays = (types: string) =>
  `Leaves part-way through a Leave year: give them the whole of that year’s ${types}, not a share, with an Adjustment.`;

/** What a leaver loses of the Annual leave they've earned, where it's given on each anniversary. */
export const vacationCut =
  "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.";

/** How to give a leaver back what `vacationCut` says they lose. */
export const leavesWithVacation =
  "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.";
