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

const code = "https://law.lis.virginia.gov";

/** What Virginia's law adds to the USA's. */
export const virginia: RegionTemplate = {
  country: "US",
  region: "US-VA",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      // What carries over never raises what may be used in a year.
      sickness: hoursEachYear(40),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Paid sick leave, for their own health or their family’s: an hour for every 30 worked, up to 40 a year, to use as it’s earned. On 1 January 2027 it’s only the law for home health workers. From 1 July 2027 it’s for every Worker of an employer of 50 or more, from 1 January 2028 of 25 or more, and from 1 January 2029 of any.",
  },
  sources: [
    {
      url: `${code}/vacode/40.1-33.3/`,
      what: "40.1-33.3: paid sick leave now is for home health workers",
      kind: "statute",
      checked,
    },
    {
      url: `${code}/vacode/40.1-33.4/`,
      what: "40.1-33.4: an hour for every 30 worked, 40 a year, and what carries over",
      kind: "statute",
      checked,
    },
    {
      url: `${code}/vacode/40.1-33.5/`,
      what: "40.1-33.5: what it’s for",
      kind: "statute",
      checked,
    },
    {
      url: `${code}/vacodefull/title40.1/chapter3/article2.1:1/`,
      what: "40.1-33.6:1 and on, from 1 July 2027: who has paid sick leave then, and when smaller employers’ Workers do",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.everycrsreport.com/files/2026-09-30_R44835_c6631a7e579eb92974eef0e856079b3f57f22df5.html",
      what: "Congressional Research Service, September 2026: paid family and medical leave is enacted, with benefits from December 2028",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Until 1 July 2027 only home health workers have this by law. Here everyone does. If you’d rather wait, leave Sickness out until your Workers have it.",
    givenAtOnce,
    replacesMedicalLeave,
    "Paid family and medical leave is enacted for later, with benefits from December 2028. Change this Policy then.",
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [needsMedicalLeave(), leaving(40)],
};
