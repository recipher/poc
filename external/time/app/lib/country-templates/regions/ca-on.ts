import {
  alsoLongIllness,
  childsDeath,
  daysAYear,
  everywhere,
  federallyRegulated,
  newCalendarYear,
  needsLongIllnessLeave,
  vacation,
  vacationCut,
  leavesWithVacation,
} from "../provincial-settings.ts";
import {
  weeksForAChild,
  yearsDaysCut,
  leavesWithDays,
} from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

const guide =
  "https://www.ontario.ca/document/your-guide-employment-standards-act-0";

/** What Ontario's law gives. */
export const ontario: RegionTemplate = {
  country: "CA",
  region: "CA-ON",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: vacation(10, [{ months: 60, allowance: 15 }]),
      sickness: daysAYear(3, { length: 2, unit: "weeks" }),
      // 17 weeks of pregnancy leave and 61 of parental leave, which need
      // only begin within 78 weeks of the birth.
      maternity: weeksForAChild(78, 17, { count: 139, unit: "weeks" }),
      paternity: weeksForAChild(63, 0, { count: 141, unit: "weeks" }),
      // Two days a calendar year, however many die.
      bereavement: daysAYear(
        2,
        { length: 2, unit: "weeks" },
        { approval: true },
      ),
      marriage: "none",
    },
  },
  about: {
    annual:
      "2 weeks after each year, 3 from five years’ service. The employer must see it’s taken within 10 months of the year it’s earned in.",
    sickness:
      "3 unpaid days a year for the Worker’s own illness or injury, after two weeks’ employment.",
    maternity:
      "17 weeks of pregnancy leave, from 17 weeks before the due date and begun by the birth, then 61 of parental leave straight after. Unpaid.",
    paternity:
      "Parental leave for a parent who took no pregnancy leave, adopters too: 63 weeks in one go, begun within 78 weeks of the birth or the child’s coming. Unpaid.",
    bereavement:
      "2 unpaid days a calendar year for deaths in the family, not 2 for each death.",
  },
  sources: [
    {
      url: `${guide}/vacation`,
      what: "Vacation: 2 weeks, 3 from five years, taken within 10 months",
      kind: "official",
      checked,
    },
    {
      url: `${guide}/sick-leave`,
      what: "Sick leave: 3 days a calendar year after two weeks’ employment, not pro-rated",
      kind: "official",
      checked,
    },
    {
      url: `${guide}/long-term-illness-leave`,
      what: "Long-term illness leave: 27 weeks in 52, after 13 weeks’ employment",
      kind: "official",
      checked,
    },
    {
      url: `${guide}/pregnancy-and-parental-leave`,
      what: "Pregnancy leave of 17 weeks, and parental leave of 61 or 63",
      kind: "official",
      checked,
    },
    {
      url: `${guide}/bereavement-leave`,
      what: "Bereavement leave: 2 days a calendar year, and whom it’s for",
      kind: "official",
      checked,
    },
    {
      url: `${guide}/child-death-leave`,
      what: "Child death leave: 104 weeks, after six months’ employment",
      kind: "official",
      checked,
    },
    {
      url: `${guide}/recent-changes`,
      what: "Changes to the Act, as of 11 December 2026: leave for the placement of a child isn’t in force",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    alsoLongIllness,
    ...everywhere,
    vacationCut,
    yearsDaysCut("Sickness and Bereavement leave"),
    "The Employment Standards Act itself wasn’t read, only the government’s guide to it.",
    "Pregnancy and parental leave are for those employed 13 weeks before the due date or the leave. Here everyone has them.",
    "Leave for the placement of a child, 16 weeks, has been passed but isn’t in force, so it isn’t here. Nor is family responsibility leave, family caregiver leave or the Act’s other leave.",
  ],
  forEachWorker: [
    federallyRegulated("Ontario"),
    newCalendarYear("Sickness or Bereavement leave"),
    leavesWithVacation,
    leavesWithDays("Sickness and Bereavement leave"),
    needsLongIllnessLeave("in any 52, after 13 weeks’ employment"),
    childsDeath("a child under 18, after six months’ employment"),
    "Is still pregnant after 17 weeks’ leave: it runs until the birth, so add the weeks over to their Maternity leave with an Adjustment.",
    "Has a stillbirth or miscarriage in the 17 weeks before the due date: Maternity leave ends 17 weeks after it began or 12 after the loss, whichever is later.",
  ],
};
