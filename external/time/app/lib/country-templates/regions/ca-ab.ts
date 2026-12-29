import {
  alsoLongIllness,
  daysAYear,
  everywhere,
  federallyRegulated,
  newCalendarYear,
  needsLongIllnessLeave,
  vacation,
} from "../provincial-settings.ts";
import {
  weeksForAChild,
  yearsDaysCut,
  leavesWithDays,
  vacationCut,
  leavesWithVacation,
} from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

const government = "https://www.alberta.ca";

/** What Alberta's law gives. */
export const alberta: RegionTemplate = {
  country: "CA",
  region: "CA-AB",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: vacation(10, [{ months: 60, allowance: 15 }]),
      sickness: daysAYear(5, { length: 90, unit: "days" }),
      // 16 weeks of maternity leave and 62 of parental leave.
      maternity: weeksForAChild(78, 13, { count: 78, unit: "weeks" }),
      paternity: weeksForAChild(62, 0, { count: 78, unit: "weeks" }),
      // Three days a calendar year, however many die.
      bereavement: daysAYear(
        3,
        { length: 90, unit: "days" },
        { approval: true },
      ),
      marriage: "none",
    },
  },
  about: {
    annual:
      "2 weeks after each year, 3 from five years’ service, taken within 12 months.",
    sickness:
      "Personal and family responsibility leave: 5 unpaid days a year after 90 days’ employment, for the Worker’s own health or their family’s needs, so record both here.",
    maternity:
      "16 weeks of maternity leave, from 13 weeks before the due date and begun by the birth, then 62 of parental leave. Unpaid.",
    paternity:
      "Parental leave for any other parent, adopters too: 62 weeks, over within 78 weeks of the birth or placement. Unpaid.",
    bereavement:
      "3 unpaid days a calendar year for deaths in the family or the loss of a pregnancy, not 3 for each.",
  },
  sources: [
    {
      url: `${government}/vacation-pay`,
      what: "Vacation: 2 weeks, 3 from five years, taken within 12 months",
      kind: "official",
      checked,
    },
    {
      url: `${government}/personal-family-responsibility-leave`,
      what: "Personal and family responsibility leave: 5 days a calendar year",
      kind: "official",
      checked,
    },
    {
      url: `${government}/long-term-illness-injury-leave`,
      what: "Long-term illness and injury leave: 27 weeks a calendar year",
      kind: "official",
      checked,
    },
    {
      url: `${government}/maternity-parental-leave`,
      what: "Maternity leave of 16 weeks and parental leave of 62",
      kind: "official",
      checked,
    },
    {
      url: `${government}/bereavement-leave`,
      what: "Bereavement leave: 3 days a calendar year, not for each death",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    alsoLongIllness,
    ...everywhere,
    vacationCut,
    yearsDaysCut("Sickness and Bereavement leave"),
    "The Employment Standards Code itself couldn’t be opened, so this rests on the government’s pages.",
    "Two parents may share the 62 weeks, and one employer needn’t give both their leave at once. Here each has 62.",
    "Maternity and parental leave are for those employed 90 days. Here everyone has them.",
    "A Worker who was absent for part of the year may be given less vacation in proportion. Time doesn’t cut it.",
    "Leave for the death or disappearance of a child wasn’t checked, so it and the Code’s other leave aren’t in this Policy.",
  ],
  forEachWorker: [
    federallyRegulated("Alberta"),
    newCalendarYear("Sickness or Bereavement leave"),
    leavesWithVacation,
    leavesWithDays("Sickness and Bereavement leave"),
    needsLongIllnessLeave("in each calendar year, after 90 days’ employment"),
    "Loses a pregnancy within 16 weeks of the due date: they have 16 weeks of Maternity leave, but no parental leave.",
  ],
};
