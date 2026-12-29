import { weeksForAChild } from "../region-settings.ts";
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
const statutes = "https://webserver.rilegislature.gov/Statutes/TITLE28";

/** What Rhode Island's law adds to the USA's. */
export const rhodeIsland: RegionTemplate = {
  country: "US",
  region: "US-RI",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      sickness: hoursEachYear(40, { wait: 90 }),
      maternity: weeksForAChild(13, 40),
      paternity: weeksForAChild(13, 12),
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Paid sick and safe leave, for their own health or their family’s: an hour for every 35 worked, up to 40 a year. The employer may have a joiner wait 90 days.",
    maternity:
      "13 weeks in a row for a new child. The state’s insurance pays for 8 of them, and for the time they can’t work before.",
    paternity:
      "13 weeks in a row for a new child, by birth or adoption. The state’s insurance pays for 8 of them.",
  },
  sources: [
    {
      url: `${archive}/20261013014234/${statutes}/28-57/28-57-5.htm`,
      what: "28-57-5, in an archive’s copy of October 2026: 40 hours a year, and 90 days’ wait",
      kind: "statute",
      checked,
    },
    {
      url: `${archive}/20261129102812/${statutes}/28-48/28-48-2.htm`,
      what: "28-48-2, in an archive’s copy of November 2026: 13 weeks of parental or family leave in two years",
      kind: "statute",
      checked,
    },
    {
      url: `${archive}/20261222033536/${statutes}/28-41/28-41-35.htm`,
      what: "28-41-35, in an archive’s copy of December 2026: 8 weeks of caregiver insurance from 1 January 2026",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.everycrsreport.com/files/2026-09-30_R44835_c6631a7e579eb92974eef0e856079b3f57f22df5.html",
      what: "Congressional Research Service, September 2026: whom each law covers",
      kind: "official",
      checked,
    },
    {
      url: "https://www.abetterbalance.org/family-leave-laws/rhode-island/",
      what: "A Better Balance on Rhode Island’s insurance: 30 weeks in all, and that only family leave keeps the job",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    givenAtOnce,
    "The legislature’s own site couldn’t be opened, so the law was read from an archive’s copies.",
    "From employers of fewer than 18, sick leave is unpaid.",
    replacesMedicalLeave,
    "The 13 weeks are one amount in two calendar years for illness, a child and family care together. Here each Arrival has its own, so someone with two children in that time has more than the law gives.",
    "Parental leave is from employers of 50 or more, after 12 months’ service. The 8 insured weeks keep the job whatever the size. Here everyone has all 13 from the first day.",
    "The state’s insurance pays for up to 30 weeks of a Worker’s own illness, but doesn’t keep the job, so it isn’t here.",
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    needsMedicalLeave(13, "state or federal medical leave"),
    leaving(40),
    "Is ill in pregnancy or after the birth, and has federal leave for it besides the 13 weeks: add it to the Arrival with an Adjustment.",
  ],
};
