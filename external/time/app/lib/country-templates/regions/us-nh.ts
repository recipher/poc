import type { CountryTemplate } from "../template.ts";
import { otherLeaveNotChecked, uncountedLeave } from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** What New Hampshire's law adds to the USA's. */
export const newHampshire: CountryTemplate = {
  country: "US",
  region: "US-NH",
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
      // As long as they're disabled, with no figure to count against.
      maternity: uncountedLeave,
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    maternity:
      "As long as they’re disabled by pregnancy or childbirth, from employers of 6 or more. The law gives no figure, so it isn’t counted here. Agree to days as they’re certified, and then to the federal 12 weeks to bond if they have them.",
  },
  sources: [
    {
      url: "https://www.nhbar.org/new-hampshire-adopts-new-parental-medical-leave-law/",
      what: "New Hampshire Bar Association on RSA 354-A:7, VI: leave with no limit while disabled by pregnancy, and the job kept",
      kind: "secondary",
      checked: "2026-12-29",
    },
    {
      url: "https://www.mclane.com/insights/preparing-for-new-hampshires-parental-medical-leave-law-what-employers-need-to-know/",
      what: "A law firm on the same law, and on the 25 hours",
      kind: "secondary",
      checked: "2026-12-29",
    },
    {
      url: "https://www.littler.com/news-analysis/asap/new-childbirth-related-leave-entitlement-many-granite-state-employees-2026",
      what: "A law firm on RSA 275:37-f: 25 hours’ unpaid leave from 1 January 2026",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.abetterbalance.org/states/new-hampshire/",
      what: "A Better Balance on New Hampshire’s leave, of January 2026: no paid sick leave law",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The state’s own site refused us, so neither law was read itself. What’s here is from the bar association and law firms.",
    "Maternity leave isn’t counted, so Time doesn’t show how much is left or refuse any.",
    "Paid family and medical leave insurance is voluntary in New Hampshire, so it isn’t here.",
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    "Has medical appointments for childbirth or recovery, or their child’s in its first year: agree to up to 25 hours unpaid, from employers of 20 or more. For anyone who has no Maternity leave, add them to the Arrival under Paternity leave with an Adjustment.",
  ],
};
