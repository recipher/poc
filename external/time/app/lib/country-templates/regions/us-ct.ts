import { weeksForAChild } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";
import {
  cutForLeavers,
  givenAtOnce,
  hoursEachYear,
  leaving,
  otherLeaveNotChecked,
  replacesMedicalLeave,
  secondYear,
  needsMedicalLeave,
} from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

const statutes = "https://www.cga.ct.gov/current/pub";

/** What Connecticut's law adds to the USA's. */
export const connecticut: RegionTemplate = {
  country: "US",
  region: "US-CT",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      // The 120th day itself is the first to take it.
      sickness: hoursEachYear(40, { wait: 119 }),
      // 12 weeks, and 2 for incapacity in pregnancy.
      maternity: weeksForAChild(14, 40),
      paternity: weeksForAChild(12, 12),
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Paid sick leave, for their own health or their family’s: an hour for every 30 worked, up to 40 a year. A joiner may use it from their 120th day. From 1 January 2027 it’s for every employer’s Workers, however few.",
    maternity:
      "12 weeks a year for the pregnancy, the birth and bonding together, and up to 2 more for a pregnancy that makes them unable to work. Everyone has the 14 here.",
    paternity:
      "12 weeks to bond with a child, by birth, adoption or fostering.",
  },
  sources: [
    {
      url: `${statutes}/chap_557.htm`,
      what: "Chapter 557: 31-57r to 31-57w on paid sick leave, and 31-51kk to 31-51qq on family and medical leave",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}/chap_814c.htm`,
      what: "46a-60(b)(7): a reasonable leave for disability from pregnancy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.abetterbalance.org/family-leave-laws/connecticut/",
      what: "A Better Balance on Connecticut’s paid leave insurance",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.fisherphillips.com/en/insights/insights/employer-cheat-sheet-for-workplace-laws-taking-effect-january-1-2027",
      what: "A law firm on what changes on 1 January 2027: paid sick leave from employers of one or more",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    givenAtOnce,
    replacesMedicalLeave,
    "The 12 weeks are one amount a year for illness, a child and family care together. Here Maternity and Paternity leave have their own.",
    "Family and medical leave is for Workers with three months’ service. Here everyone has it from the first day.",
    "Someone disabled by pregnancy has a reasonable leave besides, and the law gives no figure for it.",
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    "Is still disabled by pregnancy or childbirth, or has bonding leave left, when their 14 weeks are used: agree to a reasonable time more, and add it with an Adjustment.",
    needsMedicalLeave(12, "state or federal medical leave"),
    leaving(40),
    secondYear,
  ],
};
