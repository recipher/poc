import type { Deadline } from "../deadlines.ts";
import {
  type CarryOverRule,
  noCarryOver,
  type TypeSettings,
  type WaitingPeriodSetting,
  type WholeLastYearFrom,
  type WindowSetting,
} from "../policies.ts";

export const wholeEachYear = ({
  unit,
  allowance,
  steps = [],
  approval = false,
  wholeLastYearFrom,
  waitingPeriod,
  carryOver = noCarryOver,
}: {
  unit: "days" | "hours";
  /** In Working days, or in minutes where `unit` is hours. */
  allowance: number;
  steps?: { months: number; allowance: number }[];
  approval?: boolean;
  wholeLastYearFrom?: WholeLastYearFrom;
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
    ...(wholeLastYearFrom && { wholeLastYearFrom }),
    accrual: "upfront",
    waitingPeriod,
    carryOver,
  },
});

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
