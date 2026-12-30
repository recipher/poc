/**
 * What a note asking for a Yearly addition to a Type pro-rated by Working
 * pattern ends with, as the addition is cut down with the Allowance (ADR 0124).
 */
const cut =
  "Time cuts a Yearly addition for part-timers as it does the Allowance";

/** Where nothing read says whether the law cuts them too. */
export const cutForPartTimers = `${cut}. Where the law gives the days whole, make up the rest with an Adjustment each Leave year.`;

/** Where the law gives another week. */
export const cutToAnotherWeek = `${cut}, so it comes to one more of their own weeks.`;

/** Where a day comes for so many worked. */
export const cutByDaysWorked = `${cut}, as they work fewer days.`;
