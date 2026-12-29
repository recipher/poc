import type { RegionTemplate } from "../template.ts";
import {
  cutForLeavers,
  givenAtOnce,
  hoursEachYear,
  leaving,
  otherLeaveNotChecked,
  replacesMedicalLeave,
  needsMedicalLeave,
} from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

const statutes = "https://www.azleg.gov/ars/23";

/** What Arizona's law adds to the USA's. */
export const arizona: RegionTemplate = {
  country: "US",
  region: "US-AZ",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      // The 90th day itself is the first to take it.
      sickness: hoursEachYear(40, { wait: 89 }),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Paid sick time, for their own health or their family’s: an hour for every 30 worked, up to 40 a year. A joiner may use it from their 90th day.",
  },
  sources: [
    {
      url: `${statutes}/00371.htm`,
      what: "ARS 23-371: what the law’s words mean, including whom it covers",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}/00372.htm`,
      what: "ARS 23-372: an hour for every 30 worked, 40 hours a year or 24 under 15 employees, the 90th day, and giving it at the start of the year",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}/00373.htm`,
      what: "ARS 23-373: what paid sick time is for",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "An employer of fewer than 15 may give 24 hours a year. If yours does, change the Allowance.",
    givenAtOnce,
    "Hours left at the end of a year carry over, unless the employer pays for them. Nobody need be let use over 40 in a year, and here each starts with all 40, so none carry over.",
    replacesMedicalLeave,
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [needsMedicalLeave(), leaving(40)],
};
