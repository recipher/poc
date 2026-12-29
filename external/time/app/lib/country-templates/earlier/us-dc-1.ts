import { weeksForAChild } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";
import {
  cutForLeavers,
  givenAtOnce,
  hoursEachYear,
  leaving,
  otherLeaveNotChecked,
  replacesMedicalLeave,
} from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

const code = "https://code.dccouncil.gov/us/dc/council/code/sections";

/** What the District of Columbia's law adds to the USA's. */
export const districtOfColumbia: RegionTemplate = {
  country: "US",
  region: "US-DC",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      // Seven days of 8 hours.
      sickness: hoursEachYear(56, { wait: 90 }),
      // 16 weeks of medical leave, then 16 of family leave.
      maternity: weeksForAChild(32, 40),
      paternity: weeksForAChild(16, 12),
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Paid leave, for their own health or their family’s: seven days a year, here 56 hours, after 90 days’ service.",
    maternity:
      "16 weeks of medical leave while they can’t work, then 16 of family leave to be with the child. The District’s insurance pays for some of them: up to 2 in pregnancy, 10 for illness and 12 with a new child.",
    paternity:
      "16 weeks of family leave to be with a child, by birth, adoption or fostering. The District’s insurance pays for up to 12.",
  },
  sources: [
    {
      url: `${code}/32-531.02`,
      what: "DC Code 32-531.02: seven days of paid leave a year, 5 where there are 25 to 99 employees and 3 under 25, after 90 days’ service",
      kind: "statute",
      checked,
    },
    {
      url: `${code}/32-502`,
      what: "DC Code 32-502: 16 weeks of family leave in 24 months",
      kind: "statute",
      checked,
    },
    {
      url: `${code}/32-503`,
      what: "DC Code 32-503: 16 weeks of medical leave in 24 months",
      kind: "statute",
      checked,
    },
    {
      url: `${code}/32-541.04`,
      what: "DC Code 32-541.04: what the District’s paid leave insurance pays for, from 1 October 2026",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.everycrsreport.com/files/2026-09-30_R44835_c6631a7e579eb92974eef0e856079b3f57f22df5.html",
      what: "Congressional Research Service, September 2026: family and medical leave is from employers of 20 or more, after a year and 1,000 hours",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "An employer of 25 to 99 may give 5 days a year, and one of fewer than 25 may give 3. If yours does, change the Allowance to 40 or 24 hours.",
    "What was read of the law doesn’t say whether paid leave left at the end of a year carries over. Here it doesn’t, and each Leave year starts with the whole amount.",
    givenAtOnce,
    replacesMedicalLeave,
    "Family and medical leave are each 16 weeks in 24 months, whatever they’re used for. Here Maternity and Paternity leave have their own for each Arrival, so someone with two children in 24 months has more than the law gives.",
    "Family and medical leave are from employers of 20 or more, for Workers with a year’s service and 1,000 hours. Here everyone has them from the first day.",
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    "Works days longer than 8 hours: add to their Sickness each Leave year with an Adjustment, up to seven of their days, so 14 hours for someone on 10-hour days.",
    "Is seriously ill, or cares for a family member who is: add up to 16 of their weeks to their Sickness for each with an Adjustment, 640 hours for someone on 40 a week, less any medical or family leave they’ve had in the last 24 months.",
    leaving(56),
  ],
};
