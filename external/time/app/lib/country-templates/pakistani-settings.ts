/**
 * What Pakistan's own template and its Regions' have in common: the shape
 * their law gives a Type, and what's true of every Region's. The figures are
 * each template's own. Pure and client-safe.
 */
import type { TypeSettings } from "../policies.ts";

/**
 * Calendar days on each anniversary of the Start date, weekly days off
 * among them but not Holidays, with up to `cap` carried over.
 */
export const annualLeave = (allowance: number, cap: number): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    unit: "calendarDays",
    dayCount: { days: "exceptHolidays" },
    allowance,
    wholeFirstYear: false,
    accrual: "upfront",
    waitingPeriod: { length: 12, unit: "months", variant: "nothingUntilEnd" },
    carryOver: {
      tiers: [{ cap, expiryMonths: null }],
      deficitCarries: false,
      protectedBy: [],
    },
  },
});

/**
 * Maternity leave of so many weeks, from up to 8 before the birth, and open
 * for all of them after an early one.
 */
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

/** Calendar days for a birth, every one counted, in the Window given. */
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

/** What a Region's leaves to its Country's. */
export const restHolds =
  "The rest of Pakistan’s own template still holds here, with what it asks for each Worker.";
