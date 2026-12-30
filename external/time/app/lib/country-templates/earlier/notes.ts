// Wording only earlier versions share: of the cut at the Leaving date, before
// their templates gave leavers the whole last Leave year, and of Adjustments
// made every Leave year, before Yearly additions.

const them = (types: string) => (types.includes(" and ") ? "them" : "it");

export const yearsDaysCut = (types: string) =>
  `The law gives the year’s ${types} whole. Time cuts ${them(types)} to a share for someone who leaves part-way through a Leave year.`;

export const leavesWithDays = (types: string) =>
  `Leaves part-way through a Leave year: give them the whole of that year’s ${types}, not a share, with an Adjustment.`;

export const vacationCut =
  "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.";

export const leavesWithVacation =
  "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.";

export const cutForLeavers = (type = "Sickness") =>
  `Someone who leaves may use all the ${type} they’ve earned. Time cuts the year’s hours to a share for whoever leaves part-way through a Leave year.`;

export const leaving = (hours: number, type = "Sickness") =>
  `Leaves part-way through a Leave year: give them all ${hours} hours of that year’s ${type}, not a share, with an Adjustment.`;

export const underEighteen =
  "Is under 18: a day comes for every 15 in employment, 24 a year, so add 6 days of Annual leave each Leave year with an Adjustment. Up to 40 days carry over, not 30, so add what the cap cuts off too.";
