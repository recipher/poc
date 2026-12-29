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

/** What Saskatchewan's law gives. */
export const saskatchewan: RegionTemplate = {
  country: "CA",
  region: "CA-SK",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: vacation(15, [{ months: 120, allowance: 20 }]),
      sickness: daysAYear(12, { length: 13, unit: "weeks" }),
      // 19 weeks of maternity leave and 59 of parental leave. The Window is
      // the 86 weeks two parents have: one alone has 78.
      maternity: weeksForAChild(78, 13, { count: 86, unit: "weeks" }),
      paternity: weeksForAChild(71, 13, { count: 86, unit: "weeks" }),
      bereavement: byCase("days", [
        {
          name: "Death in the immediate family",
          allowance: 5,
          deadline: { by: "finish", count: 6, unit: "months" },
        },
        {
          name: "Loss of a pregnancy",
          allowance: 5,
          deadline: { by: "finish", count: 6, unit: "months" },
        },
      ]),
      marriage: "none",
    },
  },
  about: {
    annual:
      "3 weeks after each year, 4 from ten years’ service, taken within 12 months.",
    sickness:
      "An employer may not act against a Worker for up to 12 days’ absence a year through illness, their own or a dependent relative’s, after 13 weeks’ employment. Unpaid, and record both here.",
    maternity:
      "19 weeks of maternity leave, from 13 weeks before the due date and begun by the birth, then 59 of parental leave straight after. Unpaid.",
    paternity:
      "Parental leave for any other parent: 71 weeks, from 13 weeks before the birth or placement to 78 after, or 86 where two take it. Unpaid.",
    bereavement:
      "5 unpaid days for each death in the immediate family, or loss of a pregnancy: the Worker’s own, a relative’s, or of a child they’d have been a parent to.",
  },
  sources: [
    {
      url: "https://publications.saskatchewan.ca/api/v1/products/70351/formats/78194/download",
      what: "The Saskatchewan Employment Act, as amended to chapter 17 of 2025: sections 2-24 to 2-28, 2-40, 2-44, 2-49 to 2-51 and 2-55",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    alsoLongIllness,
    ...everywhere,
    vacationCut,
    yearsDaysCut("Sickness"),
    "Maternity and parental leave are for those employed 13 weeks. Here everyone has them.",
    "One parent alone must finish parental leave within 78 weeks of the birth. Here the Window stays open for the 86 that two have.",
    "Leave for a child’s death through crime, caring for a relative, and the Act’s other leave aren’t in this Policy.",
  ],
  forEachWorker: [
    federallyRegulated("Saskatchewan"),
    newCalendarYear("Sickness"),
    leavesWithVacation,
    leavesWithDays("Sickness"),
    needsLongIllnessLeave("in any 52, after 13 weeks’ employment"),
    "Is the one adopting parent who’ll be the child’s main carer: they have 19 weeks of adoption leave and then 59, so add 7 weeks to their Paternity leave with an Adjustment.",
    "Gives birth late, or can’t return for medical reasons: maternity leave lasts at least 6 weeks from the birth, and up to 6 longer for the second. Add the weeks to their Maternity leave with an Adjustment.",
    "Loses a pregnancy in the 20 weeks before the due date: they have 19 weeks of Maternity leave.",
  ],
};
