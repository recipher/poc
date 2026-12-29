import {
  alsoLongIllness,
  daysAYear,
  everywhere,
  federallyRegulated,
  needsLongIllnessLeave,
  vacation,
  vacationCut,
  leavesWithVacation,
} from "../provincial-settings.ts";
import {
  byCase,
  weeksForAChild,
  yearsDaysCut,
  leavesWithDays,
} from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Newfoundland and Labrador's law gives. */
export const newfoundlandAndLabrador: RegionTemplate = {
  country: "CA",
  region: "CA-NL",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: vacation(10, [{ months: 180, allowance: 15 }]),
      sickness: daysAYear(7, { length: 30, unit: "days" }),
      // 17 weeks of pregnancy leave and 61 of parental leave.
      maternity: weeksForAChild(78, 17, { count: 96, unit: "weeks" }),
      paternity: weeksForAChild(61, 0, { count: 96, unit: "weeks" }),
      bereavement: byCase("days", [
        { name: "Death in the family", allowance: 3 },
      ]),
      marriage: "none",
    },
  },
  about: {
    annual:
      "2 weeks after each year, 3 from 15 years’ service, taken within 10 months.",
    sickness:
      "7 unpaid days a year after 30 days’ employment, for the Worker’s own illness or family responsibilities, so record both here.",
    maternity:
      "17 weeks of pregnancy leave, from 17 weeks before the due date, then 61 of parental leave. Unpaid.",
    paternity:
      "Parental leave for any other parent, adopters too: 61 weeks, over within 96 weeks of the birth or the child’s coming. Unpaid.",
    bereavement:
      "1 paid day and 2 unpaid for each death. A Worker employed under 30 days has only the 2 unpaid.",
  },
  sources: [
    {
      url: "https://www.assembly.nl.ca/Legislation/sr/statutes/l02.htm",
      what: "Labour Standards Act, with chapters 21 and 35 of 2024: sections 8 and 40 to 43.11, and long-term illness leave",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    alsoLongIllness,
    ...everywhere,
    vacationCut,
    yearsDaysCut("Sickness"),
    "Vacation is for those who worked 90% of the year’s normal hours, and pregnancy, adoption and parental leave for those employed 20 weeks. Here everyone has them.",
    "Leave for a child’s death through crime, caring for a relative, and the Act’s other leave aren’t in this Policy.",
  ],
  forEachWorker: [
    federallyRegulated("Newfoundland and Labrador"),
    leavesWithVacation,
    leavesWithDays("Sickness"),
    needsLongIllnessLeave("in any 52, after 30 days’ employment"),
    "Is ill or injured through a crime: the law gives up to 104 weeks, so add more to their Sickness with an Adjustment each Leave year.",
    "Adopts: they also have 17 weeks of adoption leave, so add those to their Paternity leave with an Adjustment.",
    "Takes no parental leave, or loses the pregnancy: pregnancy leave ends 17 weeks after it began or 6 after the birth or loss, whichever is later.",
  ],
};
