import {
  alsoLongIllness,
  childsDeath,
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

const laws = "https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg";

/** What British Columbia's law gives. */
export const britishColumbia: RegionTemplate = {
  country: "CA",
  region: "CA-BC",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: vacation(10, [{ months: 60, allowance: 15 }]),
      // 5 paid days and 3 unpaid.
      sickness: daysAYear(8, { length: 90, unit: "days" }),
      // 17 weeks of maternity leave and 61 of parental leave, which need
      // only begin within 78 weeks of the birth.
      maternity: weeksForAChild(78, 13, { count: 139, unit: "weeks" }),
      paternity: weeksForAChild(62, 0, { count: 140, unit: "weeks" }),
      bereavement: byCase("days", [
        { name: "Death in the immediate family", allowance: 3 },
      ]),
      marriage: "none",
    },
  },
  about: {
    annual:
      "2 weeks after each year, 3 from five years’ service, taken within 12 months in periods of a week or more.",
    sickness:
      "5 paid days and 3 unpaid a year for the Worker’s own illness or injury, after 90 days’ employment. Time counts them as one amount.",
    maternity:
      "17 weeks of maternity leave, from 13 weeks before the due date and begun by 17 after the birth, then 61 of parental leave straight after. Unpaid.",
    paternity:
      "Parental leave for any other parent, adopters too: 62 weeks, begun within 78 weeks of the birth or placement. Unpaid.",
    bereavement:
      "3 unpaid days for each death. Immediate family is a spouse, child, parent, guardian, sibling, grandchild or grandparent, a spouse’s child or parent, and anyone who lives with the Worker as family.",
  },
  sources: [
    {
      url: `${laws}/96113_01`,
      what: "Employment Standards Act, current to 15 December 2026: sections 49 to 53, 57 and 58",
      kind: "statute",
      checked,
    },
    {
      url: `${laws}/396_95`,
      what: "Employment Standards Regulation, section 45.031: 5 paid days of illness or injury leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://www2.gov.bc.ca/gov/content/employment-business/employment-standards-advice/employment-standards/forms-resources/igm/updates",
      what: "Changes to the Act and Regulation in 2025 and 2026",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    alsoLongIllness,
    ...everywhere,
    vacationCut,
    yearsDaysCut("Sickness"),
    "Maternity and parental leave together are at most 78 weeks, with any extra for health. Time adds up one Type’s weeks, not two’s.",
    "Family responsibility leave, 5 unpaid days a year, and the Act’s other leave aren’t in this Policy.",
  ],
  forEachWorker: [
    federallyRegulated("British Columbia"),
    newCalendarYear("Sickness"),
    leavesWithVacation,
    leavesWithDays("Sickness"),
    needsLongIllnessLeave("in any 52"),
    childsDeath("a child under 19"),
    "Can’t return after maternity leave for reasons of the birth, or has a child who needs more care: add up to 6 weeks to their Maternity leave for the first, or 5 to either Type for the second, with an Adjustment.",
    "Loses a pregnancy: Maternity leave lasts up to 6 weeks from the loss.",
  ],
};
