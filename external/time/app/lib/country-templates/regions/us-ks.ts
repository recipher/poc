import type { CountryTemplate } from "../template.ts";
import { otherLeaveNotChecked, uncountedLeave } from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** What Kansas' law adds to the USA's. */
export const kansas: CountryTemplate = {
  country: "US",
  region: "US-KS",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      sickness: "none",
      // A reasonable period, with no figure to count against.
      maternity: uncountedLeave,
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    maternity:
      "A reasonable time for childbearing, from every employer the state’s discrimination law covers. The law gives no figure, so it isn’t counted here. Agree to as long as they’re unable to work, and then to the federal 12 weeks to bond if they have them.",
  },
  sources: [
    {
      url: "https://www.law.cornell.edu/regulations/kansas/K-A-R-21-32-6",
      what: "KAR 21-32-6: leave of absence for childbearing for a reasonable period, and the job kept",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.hrmorning.com/state-family-and-medical-leave-laws/",
      what: "HRMorning by state, August 2023: no family and medical leave law beyond the federal in Kansas",
      kind: "secondary",
      checked,
    },
    {
      url: "https://nationalpartnership.org/wp-content/uploads/2023/02/paid-sick-days-statutes.pdf",
      what: "National Partnership for Women & Families, July 2026: no paid sick leave law in Kansas",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Maternity leave isn’t counted, so Time doesn’t show how much is left or refuse any.",
    "Kansas gives nothing else of the six Types to private employers’ Workers.",
    otherLeaveNotChecked,
  ],
  forEachWorker: [],
};
