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
} from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** What New Jersey's law adds to the USA's. */
export const newJersey: RegionTemplate = {
  country: "US",
  region: "US-NJ",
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
      // 26 weeks at most while disabled, then 12 to bond.
      maternity: weeksForAChild(38, 40),
      paternity: weeksForAChild(12, 12),
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Earned sick leave, for their own health or their family’s: an hour for every 30 worked, up to 40 a year. A joiner may use it from their 120th day.",
    maternity:
      "Paid by the state’s insurance: up to 26 weeks while they can’t work, though 10 to 12 is usual, and then 12 to bond with the child.",
    paternity:
      "Paid by the state’s insurance: 12 weeks to bond with a child, by birth, adoption or fostering.",
  },
  sources: [
    {
      url: "https://www.nj.gov/labor/myworkrights/leave-benefits/sick-leave/",
      what: "Department of Labor on earned sick leave: 40 hours a year, the 120th day, and giving it at once",
      kind: "official",
      checked,
    },
    {
      url: "https://www.nj.gov/labor/myleavebenefits/worker/maternity/",
      what: "Department of Labor on leave for a birth: what’s usual, and 12 weeks to bond",
      kind: "official",
      checked,
    },
    {
      url: "https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-14-1-5",
      what: "NJAC 13:14-1.5: 12 weeks of family leave in 24 months, whatever leave they’ve had for a disability",
      kind: "statute",
      checked: "2026-12-29",
    },
    {
      url: "https://www.everycrsreport.com/files/2026-09-30_R44835_c6631a7e579eb92974eef0e856079b3f57f22df5.html",
      what: "Congressional Research Service, September 2026: 26 weeks of disability insurance and 12 of family leave insurance, 38 in all",
      kind: "official",
      checked,
    },
    {
      url: "https://www.nj.gov/labor/myleavebenefits/worker/job-protection-information/more-protections.shtml",
      what: "Department of Labor: from 17 July 2026 the job is kept while insurance is paid, whatever the employer’s size, and who has family leave",
      kind: "official",
      checked: "2026-12-29",
    },
    {
      url: "https://www.paycom.com/resources/blog/leave-laws-effective-jan-1-2027-what-employers-should-know/",
      what: "A payroll firm on what changes in 2027: family leave from employers of 10 or more, about 17 July",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    givenAtOnce,
    replacesMedicalLeave,
    "The 26 weeks are only for as long as a Worker is unable to work. Here the 38 weeks are one amount, however they’re split.",
    "Family leave is one 12 weeks for a child and family care together. Here Maternity and Paternity leave have their own.",
    "Family leave is from employers of 15 or more, after three months’ service and 250 hours. From about 17 July 2027 it’s from employers of 10 or more. Paid family leave keeps the job from any employer. Here everyone has it from the first day.",
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    "Is seriously ill: add up to 26 of their weeks to their Sickness with an Adjustment, 1,040 hours for someone on 40 a week, less any disability leave they’ve had for the same illness. For a seriously ill family member, add up to 12 in the same way.",
    leaving(40),
    secondYear,
  ],
};
