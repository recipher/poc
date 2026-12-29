import { weeksForAChild } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";
import { otherLeaveNotChecked } from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** What Wisconsin's law adds to the USA's. */
export const wisconsin: RegionTemplate = {
  country: "US",
  region: "US-WI",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      sickness: "none",
      // The federal 12 weeks, and the state's 6 where those go on illness.
      maternity: weeksForAChild(18, 40),
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    maternity:
      "Unpaid: 6 weeks a year for a birth or an adoption, starting within 16 weeks of it. The federal 12 weeks run alongside, unless they’re used for illness in pregnancy or after the birth, which the state’s 6 can’t be. The two then come to 18, so everyone has 18 here.",
  },
  sources: [
    {
      url: "https://web.archive.org/web/20261222034000/https://docs.legis.wisconsin.gov/statutes/statutes/103/10",
      what: "103.10, in an archive’s copy of December 2026: 6 weeks for a child, 2 for a family member’s illness, 8 in all, and 2 for their own",
      kind: "statute",
      checked: "2026-12-29",
    },
    {
      url: "https://www.hrmorning.com/state-family-and-medical-leave-laws/",
      what: "HRMorning by state, August 2023: whom the law covers",
      kind: "secondary",
      checked,
    },
    {
      url: "https://nationalpartnership.org/wp-content/uploads/2023/02/paid-sick-days-statutes.pdf",
      what: "National Partnership for Women & Families, July 2026: no paid sick leave law in Wisconsin",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The legislature’s own site couldn’t be opened, so the law was read from an archive’s copy.",
    "The state’s 6 weeks must start within 16 weeks of the birth or adoption. Here the 18 may be taken until the child has been there a year.",
    "The state’s 2 weeks for a Worker’s own illness and 6 for a parent who didn’t give birth are within the federal 12, so Sickness and Paternity leave are left to the Country Policy.",
    "This is from employers of 50 or more, for Workers with 52 weeks’ service and 1,000 hours. Here everyone has it from the first day.",
    "Wisconsin requires no paid sick leave.",
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    "Has used the federal 12 weeks for something else, such as their own illness, and has a child they didn’t give birth to: add the state’s 6 weeks to the Arrival with an Adjustment.",
  ],
};
