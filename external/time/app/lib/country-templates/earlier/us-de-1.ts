import { weeksForAChild } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";
import { otherLeaveNotChecked, secondYear } from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** What Delaware's law adds to the USA's. */
export const delaware: RegionTemplate = {
  country: "US",
  region: "US-DE",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      sickness: "none",
      maternity: weeksForAChild(12, 40),
      paternity: weeksForAChild(12, 12),
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    maternity:
      "Paid by the state’s insurance: 12 weeks a year for the pregnancy, the birth and bonding together. Federal law gives as much, unpaid and only from employers of 50 or more: Delaware’s is of 10 or more.",
    paternity:
      "Paid by the state’s insurance: 12 weeks to bond with a child, by birth, adoption or fostering, from employers of 10 or more.",
  },
  sources: [
    {
      url: "https://delcode.delaware.gov/title19/c037/index.html",
      what: "Title 19, chapter 37, the Healthy Delaware Families Act: 12 weeks a year in all, 6 in 24 months for illness and family care, and whom it covers",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.abetterbalance.org/family-leave-laws/delaware/",
      what: "A Better Balance on Delaware’s paid family and medical leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Delaware requires no paid sick leave. Its insurance pays for 6 weeks of a Worker’s own serious illness in 24 months, from employers of 25 or more. That’s less than the federal 12 weeks, so Sickness is left to the Country Policy.",
    "The 12 weeks are one amount a year for illness, a child and family care together, and an employer of both parents may have them share it. Here each Type has its own.",
    "The leave is for Workers with 12 months’ service and 1,250 hours in the last 12 months. Here everyone has it from the first day.",
    otherLeaveNotChecked,
  ],
  forEachWorker: [secondYear],
};
