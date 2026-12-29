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

const legislature = "https://nslegislature.ca";

/** What Nova Scotia's law gives. */
export const novaScotia: RegionTemplate = {
  country: "CA",
  region: "CA-NS",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: vacation(10, [{ months: 96, allowance: 15 }]),
      // 5 days for illness, and 3 for a relative's or for appointments.
      sickness: daysAYear(8, "none"),
      // 16 weeks of pregnancy leave and 61 of parental leave.
      maternity: weeksForAChild(77, 16, { count: 18, unit: "months" }),
      paternity: weeksForAChild(77, 0, { count: 18, unit: "months" }),
      bereavement: byCase("days", [
        { name: "Death in the family", allowance: 5, mostBlocks: 1 },
        { name: "End of a pregnancy", allowance: 5, mostBlocks: 1 },
        {
          name: "End of the Worker’s own pregnancy after 19 weeks",
          allowance: 80,
          mostBlocks: 1,
        },
      ]),
      marriage: "none",
    },
  },
  about: {
    annual:
      "2 weeks after each year, 3 from eight years’ service, taken within 10 months.",
    sickness:
      "5 unpaid days a year for the Worker’s own illness or injury, and 3 more for a relative’s or for medical appointments. Time counts them as one amount, so record both here.",
    maternity:
      "16 weeks of pregnancy leave, from 16 weeks before the due date, then 61 of parental leave straight after. Unpaid.",
    paternity:
      "Parental leave for a parent who took no pregnancy leave, adopters too: up to 77 weeks, within 18 months of the child’s coming home. Unpaid.",
    bereavement:
      "5 consecutive Working days for a death, or for the end of a pregnancy: the Worker’s own, their partner’s, a surrogate’s or a birth mother’s. A Worker whose own pregnancy ends after 19 weeks has 16 weeks instead, here 80 days.",
  },
  sources: [
    {
      url: `${legislature}/sites/default/files/legc/statutes/labour%20standards%20code.pdf`,
      what: "Labour Standards Code, consolidated to 1 January 2025: sections 32, 59 to 59G, 60A and 60G",
      kind: "statute",
      checked,
    },
    {
      url: "https://novascotia.ca/lae/employmentrights/docs/LabourStandardsCodeGuide.pdf",
      what: "The government’s guide to the Code, April 2026: vacation from the ninth year, and pregnancy, parental and end of pregnancy leave without a length of service",
      kind: "official",
      checked,
    },
    {
      url: `${legislature}/legc/bills/65th_1st/1st_read/b256.htm`,
      what: "Bill 256 of 2026, as introduced: it changes tips and overtime, not leave",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    alsoLongIllness,
    ...everywhere,
    vacationCut,
    yearsDaysCut("Sickness"),
    "The Code was read as of 1 January 2025, and the government’s guide as of April 2026. No later change to leave was found.",
    "Leave for a child’s death or disappearance through crime, emergency and caregiver leave, and the Code’s other leave aren’t in this Policy.",
  ],
  forEachWorker: [
    federallyRegulated("Nova Scotia"),
    newCalendarYear("Sickness"),
    leavesWithVacation,
    leavesWithDays("Sickness"),
    needsLongIllnessLeave("in any 52, after three months’ employment"),
    "Works more than five days a week and loses their own pregnancy after 19 weeks: add 16 days of Bereavement leave with an Adjustment for each day over five.",
    "Loses their pregnancy after more than 10 weeks of Maternity leave: they have 6 more weeks from that day, not 16.",
  ],
};
