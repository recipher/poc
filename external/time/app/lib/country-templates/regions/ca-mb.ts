import {
  alsoLongIllness,
  daysAYear,
  everywhere,
  federallyRegulated,
  needsLongIllnessLeave,
  vacation,
} from "../provincial-settings.ts";
import {
  byCase,
  weeksForAChild,
  yearsDaysCut,
  leavesWithDays,
  vacationCut,
  leavesWithVacation,
} from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Manitoba's law gives. */
export const manitoba: RegionTemplate = {
  country: "CA",
  region: "CA-MB",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: vacation(10, [{ months: 60, allowance: 15 }]),
      sickness: daysAYear(3, { length: 30, unit: "days" }),
      // 17 weeks of maternity leave and 63 of parental leave, which need only
      // begin within 18 months: 33 months holds 63 weeks more.
      maternity: weeksForAChild(80, 17, { count: 33, unit: "months" }),
      paternity: weeksForAChild(63, 0, { count: 33, unit: "months" }),
      bereavement: byCase("days", [
        { name: "Death in the family", allowance: 5 },
        { name: "Loss of a pregnancy", allowance: 5 },
      ]),
      marriage: "none",
    },
  },
  about: {
    annual:
      "2 weeks after each year, 3 from five years’ service, taken within 10 months.",
    sickness:
      "Family leave: 3 unpaid days a year after 30 days’ employment, for the Worker’s own health or their family’s needs, so record both here.",
    maternity:
      "17 weeks of maternity leave, from 17 weeks before the due date to 17 after the birth, then 63 of parental leave straight after. Unpaid.",
    paternity:
      "Parental leave for any other parent, adopters too: 63 weeks in one go, begun within 18 months of the birth or adoption. Unpaid.",
    bereavement:
      "5 unpaid days for each death in the family or loss of a pregnancy, after 30 days’ employment.",
  },
  sources: [
    {
      url: "https://web2.gov.mb.ca/laws/statutes/ccsm/e110.php",
      what: "The Employment Standards Code, current to 25 December 2026: sections 34 to 35, 53 to 58, 59.3, 59.4 and 59.10",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    alsoLongIllness,
    ...everywhere,
    vacationCut,
    yearsDaysCut("Sickness"),
    "Maternity and parental leave are for those employed seven months, and bereavement leave for those employed 30 days. Here everyone has them.",
    "Leave for a child’s death through crime, caring for a relative, and the Code’s other leave aren’t in this Policy.",
  ],
  forEachWorker: [
    federallyRegulated("Manitoba"),
    leavesWithVacation,
    leavesWithDays("Sickness"),
    needsLongIllnessLeave("in any 52, in one go, after 90 days’ employment"),
    "Gives birth after the due date: add the days between to their Maternity leave with an Adjustment, in whole weeks.",
    "Adopts, or has a child by a surrogate: they may also have 16 weeks of attachment leave, so add those to their Paternity leave with an Adjustment.",
  ],
};
