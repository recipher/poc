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

const archive = "https://web.archive.org/web";

/** What Nebraska's law adds to the USA's. */
export const nebraska: RegionTemplate = {
  country: "US",
  region: "US-NE",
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
      "Paid sick time, for their own health or their family’s: an hour for every 30 worked, up to 56 a year, to use as it’s earned.",
  },
  sources: [
    {
      url: `${archive}/20260930045823/https://www.nebraskalegislature.gov/laws/statutes.php?statute=48-3802`,
      what: "48-3802, in an archive’s copy of September 2026: whom the law covers, and what a small business is",
      kind: "statute",
      checked,
    },
    {
      url: `${archive}/20261008061944/https://www.nebraskalegislature.gov/laws/statutes.php?statute=48-3803`,
      what: "48-3803, in an archive’s copy of October 2026: 56 hours a year or 40 from a small business, giving it at once, and what carries over",
      kind: "statute",
      checked,
    },
    {
      url: `${archive}/20260816172342/https://nebraskalegislature.gov/laws/statutes.php?statute=48-3804`,
      what: "48-3804, in an archive’s copy of August 2026: what it’s for",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    givenAtOnce,
    "The legislature’s own site couldn’t be opened, so the law was read from an archive’s copies.",
    "A small business may give 40 hours a year, and an employer of 10 or fewer none. If yours is one, change the Allowance.",
    "Someone starts to earn the hours after 80 hours’ work. Here they have them from the first day.",
    replacesMedicalLeave,
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [needsMedicalLeave(), leaving(56)],
};
