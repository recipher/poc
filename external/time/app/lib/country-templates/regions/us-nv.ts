import type { CountryTemplate } from "../template.ts";
import {
  cutForLeavers,
  hoursEachYear,
  leaving,
  otherLeaveNotChecked,
} from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

const labor = "https://www.labor.nv.gov/siteassets/employer";

/** What Nevada's law adds to the USA's. */
export const nevada: CountryTemplate = {
  country: "US",
  region: "US-NV",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      // The 90th day itself is the first to take it.
      annual: hoursEachYear(40, { wait: 89, approval: true }),
      sickness: "none",
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "Paid leave for any reason, illness too: about an hour for every 52 worked, up to 40 a year. A joiner may use it from their 90th day. Someone ill may use it, so there’s no separate paid sick leave.",
  },
  sources: [
    {
      url: `${labor}/24.08.19_AO-2024-08_-_Paid_Leave_and_CBA_Term.pdf`,
      what: "Labor Commissioner’s opinion of August 2024, quoting NRS 608.0197: any reason, the 90th day, 40 hours a year, and no duty in an employer’s first two years",
      kind: "official",
      checked,
    },
    {
      url: `${labor}/Rules_to_be_Observed_by_Employers_June_2021.pdf`,
      what: "Labor Commissioner: 0.01923 hours for each hour worked, from employers of 50 or more",
      kind: "official",
      checked: "2026-12-29",
    },
    {
      url: "https://nationalpartnership.org/wp-content/uploads/2023/02/paid-sick-days-statutes.pdf",
      what: "National Partnership for Women & Families, July 2026: the same law as it’s now in force",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The statute’s own site refused us, so it was read as the Labor Commissioner quotes it.",
    "This is from employers of 50 or more, and not in their first two years. Here everyone has it.",
    "The law has a Worker earn the hours as they work, which Time can’t count. Here everyone has the year’s hours at its start, part-timers too, which is never less.",
    "Hours left at the end of a year may carry over, but the employer may limit use to 40 a year. Here each Leave year starts with all 40, so none carry over.",
    cutForLeavers("Annual leave"),
    otherLeaveNotChecked,
  ],
  forEachWorker: [leaving(40, "Annual leave")],
};
