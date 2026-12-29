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

const statutes = "https://www.akleg.gov/basis/statutes.asp?media=print";

/** What Alaska's law adds to the USA's. */
export const alaska: RegionTemplate = {
  country: "US",
  region: "US-AK",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      // What carries over never raises what may be used in a year.
      sickness: hoursEachYear(56),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Paid sick leave, for their own health or their family’s: an hour for every 30 worked, up to 56 a year, to use from the first day.",
  },
  sources: [
    {
      url: `${statutes}&secStart=23.10.066&secEnd=23.10.066`,
      what: "AS 23.10.066: an hour for every 30 worked, and 56 hours a year, or 40 where the employer has fewer than 15 employees",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}&secStart=23.10.067&secEnd=23.10.069`,
      what: "AS 23.10.067 to 23.10.069: what paid sick leave is for, and how it’s used",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    givenAtOnce,
    "An employer of fewer than 15 may give 40 hours a year. If yours does, change the Allowance.",
    replacesMedicalLeave,
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [needsMedicalLeave(), leaving(56)],
};
