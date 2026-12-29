import { weeksForAChild } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";
import { otherLeaveNotChecked } from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** What Tennessee's law adds to the USA's. */
export const tennessee: RegionTemplate = {
  country: "US",
  region: "US-TN",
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
      // Four months, 17 1/3 weeks, rounded up to whole weeks.
      maternity: weeksForAChild(18, 40),
      paternity: weeksForAChild(18, 12),
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    maternity:
      "Up to four months for pregnancy, childbirth, nursing or adoption, which is 17⅓ weeks, here 18. It may be unpaid.",
    paternity:
      "Up to four months for a birth or an adoption, for men as for women, which is 17⅓ weeks, here 18. It may be unpaid.",
  },
  sources: [
    {
      url: "https://www.ctas.tennessee.edu/node/1008/printable/print",
      what: "University of Tennessee’s advisory service on TCA 4-21-408: four months, for men and women, from employers of 100 or more, after 12 months",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.hrmorning.com/state-family-and-medical-leave-laws/",
      what: "HRMorning by state, August 2023: the same law",
      kind: "secondary",
      checked,
    },
    {
      url: "https://nationalpartnership.org/wp-content/uploads/2023/02/paid-sick-days-statutes.pdf",
      what: "National Partnership for Women & Families, July 2026: no paid sick leave law in Tennessee",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The statute itself couldn’t be opened. What’s here is from the university’s guide for counties and another’s summary.",
    "This is from employers of 100 or more at a site, for full-time Workers with 12 months’ service. Here everyone has it from the first day.",
    "Tennessee gives nothing else of the six Types to private employers’ Workers.",
    otherLeaveNotChecked,
  ],
  forEachWorker: [],
};
