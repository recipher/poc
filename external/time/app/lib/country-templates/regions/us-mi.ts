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

/** What Michigan's law adds to the USA's. */
export const michigan: RegionTemplate = {
  country: "US",
  region: "US-MI",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      sickness: hoursEachYear(72, { wait: 120 }),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Earned sick time, for their own health or their family’s: an hour for every 30 worked, up to 72 a year. The employer may have a joiner wait 120 days.",
  },
  sources: [
    {
      url: `${archive}/20260108153652/https://www.legislature.mi.gov/documents/mcl/pdf/MCL-408-963.pdf`,
      what: "MCL 408.963, in an archive’s copy of January 2026: 72 hours a year, 40 from a small business, 120 days, and giving it at once",
      kind: "statute",
      checked,
    },
    {
      url: `${archive}/20250618114958/https://legislature.mi.gov/documents/mcl/pdf/mcl-408-962.pdf`,
      what: "MCL 408.962, in an archive’s copy of June 2025: a small business has 10 employees or fewer",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.everycrsreport.com/files/2026-09-30_R44835_c6631a7e579eb92974eef0e856079b3f57f22df5.html",
      what: "Congressional Research Service, September 2026: the states with paid family and medical leave, Michigan not among them",
      kind: "official",
      checked,
    },
    {
      url: "https://nationalpartnership.org/wp-content/uploads/2023/02/paid-sick-days-statutes.pdf",
      what: "National Partnership for Women & Families, July 2026: Michigan’s sick time as it’s now in force",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    givenAtOnce,
    "The legislature’s own site couldn’t be opened, so the law was read from an archive’s copies.",
    "A small business, with 10 employees or fewer, may give 40 hours a year. If yours is one, change the Allowance.",
    replacesMedicalLeave,
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [needsMedicalLeave(), leaving(72)],
};
