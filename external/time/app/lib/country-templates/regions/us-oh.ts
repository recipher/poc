import type { CountryTemplate } from "../template.ts";
import { otherLeaveNotChecked, uncountedLeave } from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** What Ohio's law adds to the USA's. */
export const ohio: CountryTemplate = {
  country: "US",
  region: "US-OH",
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
      "A reasonable time for childbearing, even from an employer with no leave policy. The law gives no figure, so it isn’t counted here. Agree to as long as they’re unable to work, and then to the federal 12 weeks to bond if they have them.",
  },
  sources: [
    {
      url: "https://www.law.cornell.edu/regulations/ohio/Ohio-Admin-Code-4112-5-05",
      what: "OAC 4112-5-05(G): leave of absence for childbearing for a reasonable period",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.hrmorning.com/state-family-and-medical-leave-laws/",
      what: "HRMorning by state, August 2023: no family and medical leave law beyond the federal in Ohio",
      kind: "secondary",
      checked,
    },
    {
      url: "https://nationalpartnership.org/wp-content/uploads/2023/02/paid-sick-days-statutes.pdf",
      what: "National Partnership for Women & Families, July 2026: no paid sick leave law in Ohio",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Maternity leave isn’t counted, so Time doesn’t show how much is left or refuse any.",
    "Where the employer has a leave policy, its terms apply, such as the service it asks for. Here everyone has the leave.",
    "Ohio gives nothing else of the six Types to private employers’ Workers.",
    otherLeaveNotChecked,
  ],
  forEachWorker: [],
};
