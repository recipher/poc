import type { TypeSettings, WholeLastYearFrom } from "../policies.ts";

export const annualLeave = (
  allowance: number,
  cap: number,
  given: { wholeLastYearFrom?: WholeLastYearFrom } = {},
): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    unit: "calendarDays",
    dayCount: { days: "exceptHolidays" },
    allowance,
    wholeFirstYear: false,
    ...given,
    accrual: "upfront",
    waitingPeriod: { length: 12, unit: "months", variant: "nothingUntilEnd" },
    carryOver: {
      tiers: [{ cap, expiryMonths: null }],
      deficitCarries: false,
      protectedBy: [],
    },
  },
});

export const weeksForABirth = (allowance: number): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "arrival",
    unit: "weeks",
    allowance,
    allowanceForSeveral: null,
    window: {
      opensWeeksBefore: 8,
      closes: { count: allowance + 2, unit: "weeks" },
    },
    mostBlocks: null,
  },
});

export const daysForABirth = (
  allowance: number,
  {
    opensWeeksBefore,
    closesWeeksAfter,
  }: { opensWeeksBefore: number; closesWeeksAfter: number },
): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "arrival",
    unit: "calendarDays",
    allowance,
    allowanceForSeveral: null,
    window: {
      opensWeeksBefore,
      closes: { count: closesWeeksAfter, unit: "weeks" },
    },
    mostBlocks: null,
  },
});

export const restHolds =
  "The rest of Pakistan’s own template still holds here, with what it asks for each Worker.";
