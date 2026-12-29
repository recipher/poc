import type { CountryTemplate } from "../template.ts";
import { otherLeaveNotChecked, uncountedLeave } from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** What Hawaii's law adds to the USA's. */
export const hawaii: CountryTemplate = {
  country: "US",
  region: "US-HI",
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
      // As long as the physician says, with no figure to count against.
      maternity: uncountedLeave,
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    maternity:
      "As long as they’re disabled by pregnancy or childbirth: the law gives no figure, and leaves what’s reasonable to their physician. It isn’t counted here, so agree to days as they’re certified, and then to the federal 12 weeks to bond, or the state’s 4, whichever they have.",
  },
  sources: [
    {
      url: "https://www.law.cornell.edu/regulations/hawaii/Haw-Code-R-SS-12-46-108",
      what: "HAR 12-46-108: leave for a reasonable period while disabled by pregnancy, as the physician determines",
      kind: "statute",
      checked,
    },
    {
      url: "https://labor.hawaii.gov/wsd/hawaii-family-leave/",
      what: "Department of Labor on family leave: 4 weeks a calendar year for a child or a family member’s illness, from employers of 100 or more, after 6 months",
      kind: "official",
      checked,
    },
    {
      url: "https://nationalpartnership.org/wp-content/uploads/2023/02/paid-sick-days-statutes.pdf",
      what: "National Partnership for Women & Families, July 2026: no paid sick leave law in Hawaii",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The state’s family leave is 4 weeks a calendar year for a child or a seriously ill family member. That’s within the federal 12 weeks, so Paternity leave is left to the Country Policy. If that gives none, set 4 weeks here.",
    "Maternity leave isn’t counted, so Time doesn’t show how much is left or refuse any.",
    "Hawaii requires no paid sick leave. Its temporary disability insurance pays part of a Worker’s wages while they’re ill, but gives no leave.",
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    "Has no federal family leave, and has a child or a seriously ill family member: agree to 4 weeks a calendar year once they’ve 6 months’ service.",
  ],
};
