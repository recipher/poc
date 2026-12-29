import { weeksForAChild } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";
import {
  cutForLeavers,
  hoursEachYear,
  leaving,
  otherLeaveNotChecked,
  secondYear,
} from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

const statutes = "https://legislature.maine.gov/statutes/26";

/** What Maine's law adds to the USA's. */
export const maine: RegionTemplate = {
  country: "US",
  region: "US-ME",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: hoursEachYear(40, {
        wait: 120,
        approval: true,
        carryOver: { cap: 40, expiryMonths: 12 },
      }),
      sickness: "none",
      maternity: weeksForAChild(12, 40),
      paternity: weeksForAChild(12, 12),
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "Paid leave for any reason, illness too: an hour for every 40 worked, up to 40 a year, to use after 120 days. Up to 40 hours left at the end of a year carry over, on top of the next year’s.",
    maternity:
      "Paid by the state’s insurance: 12 weeks a year for the pregnancy, the birth and bonding together.",
    paternity:
      "Paid by the state’s insurance: 12 weeks to bond with a child, by birth, adoption or fostering.",
  },
  sources: [
    {
      url: `${statutes}/title26sec637-2.html`,
      what: "26 MRS 637: earned paid leave for any reason, 40 hours a year, 120 days, and what carries over",
      kind: "statute",
      checked: "2026-12-29",
    },
    {
      url: `${statutes}/title26sec850-B.html`,
      what: "26 MRS 850-B: paid family and medical leave, 12 weeks a year",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}/title26sec850-J.html`,
      what: "26 MRS 850-J: the job is kept after 120 days",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}/title26sec843.html`,
      what: "26 MRS 843: what family medical leave is, a death on active duty among it",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}/title26sec844.html`,
      what: "26 MRS 844: family medical leave of 10 weeks in two years, from employers of 15 or more",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.abetterbalance.org/family-leave-laws/maine/",
      what: "A Better Balance on Maine’s paid leave: 12 weeks a year in all",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Earned paid leave is from employers of more than 10. Here everyone has it.",
    "The law has a Worker earn an hour for every 40 worked, which Time can’t count. Here everyone has the year’s hours at its start, part-timers too, which is never less.",
    "The law’s weeks are one amount a year for illness, a child and family care together. Here Maternity and Paternity leave have their own.",
    "The law’s 12 weeks don’t stop medical leave in pregnancy or recovery being followed at once by family leave. It isn’t clear whether the two may pass 12 together: a guide to the law says not. Here Maternity leave is 12.",
    "Family medical leave for a family member who dies on active duty isn’t here: it’s within the state’s 10 weeks in two years.",
    "Maine requires no paid sick leave besides. Its 12 weeks for a Worker’s own illness are no more than the federal ones, so Sickness is left to the Country Policy.",
    cutForLeavers("Annual leave"),
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    "Has used Maternity leave for illness in pregnancy or recovery, and has under 12 weeks left to bond: ask the state whether they may have more, and add it with an Adjustment.",
    leaving(40, "Annual leave"),
    secondYear,
  ],
};
