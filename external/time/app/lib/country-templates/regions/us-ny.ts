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

/** What New York's law adds to the USA's. */
export const newYork: RegionTemplate = {
  country: "US",
  region: "US-NY",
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
      // Disability and family leave together, the most in 52 weeks.
      maternity: weeksForAChild(26, 40),
      paternity: weeksForAChild(12, 12),
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Paid sick leave, for their own health or their family’s: an hour for every 30 worked, up to 56 a year, to use as it’s earned. Someone pregnant has 20 hours more for prenatal care: see below.",
    maternity:
      "Paid by insurance: disability benefits while they can’t work, usually 4 weeks before the birth and 6 to 8 after, then 12 weeks of Paid Family Leave to bond. The two come to 26 weeks at most in 52.",
    paternity:
      "Paid Family Leave: 12 weeks to bond with a child, by birth, adoption or fostering.",
  },
  sources: [
    {
      url: "https://www.ny.gov/programs/new-york-paid-sick-leave",
      what: "The state on paid sick leave: 56 hours a year from employers of 100 or more, 40 from smaller, and how it’s earned",
      kind: "official",
      checked,
    },
    {
      url: "https://www.ny.gov/new-york-state-paid-prenatal-leave",
      what: "The state on paid prenatal leave: 20 hours besides sick leave",
      kind: "official",
      checked: "2026-12-29",
    },
    {
      url: "https://www.wcb.ny.gov/content/main/DisabilityBenefits/employee-disability-benefits.jsp",
      what: "Workers’ Compensation Board on disability benefits: 26 weeks in 52, and what’s usual for a birth",
      kind: "official",
      checked,
    },
    {
      url: "https://www.abetterbalance.org/family-leave-laws/new-york/",
      what: "A Better Balance on New York’s insurance: 12 weeks of family leave, 26 with disability, and which keeps the job",
      kind: "secondary",
      checked,
    },
    {
      url: "https://nationalpartnership.org/wp-content/uploads/2023/02/paid-sick-days-statutes.pdf",
      what: "National Partnership for Women & Families, July 2026: New York City’s and Westchester County’s own laws",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    givenAtOnce,
    "The state’s statutes couldn’t be opened. The figures are its agencies’ and others’.",
    "New York City and Westchester County have sick leave laws of their own. An Account Policy for New York is the place for them.",
    "Employers of 5 to 99 may give 40 hours a year, and those of 4 or fewer with a net income of $1 million or less may give theirs unpaid. If yours is one, change the Allowance.",
    replacesMedicalLeave,
    "Only Paid Family Leave keeps the job. Disability benefits pay a Worker who’s off but don’t give the leave, so 26 weeks is more than some are due.",
    "The weeks are one amount a year for illness, a child and family care together. Here Maternity and Paternity leave have their own.",
    "Paid Family Leave is for Workers employed 26 weeks. Here everyone has it from the first day.",
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    "Is pregnant: add 20 hours to their Sickness with an Adjustment, for prenatal care in any 52 weeks.",
    needsMedicalLeave(),
    leaving(56),
    secondYear,
  ],
};
