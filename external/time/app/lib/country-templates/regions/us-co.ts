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

const legislature = "https://leg.colorado.gov/bills";

/** What Colorado's law adds to the USA's. */
export const colorado: RegionTemplate = {
  country: "US",
  region: "US-CO",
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
      sickness: hoursEachYear(48),
      // 12 weeks, and 4 more for complications.
      maternity: weeksForAChild(16, 40),
      paternity: weeksForAChild(12, 12),
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Paid sick leave, for their own health or their family’s: an hour for every 30 worked, up to 48 a year, to use as it’s earned. It’s also for a death in the family, so Bereavement leave has nothing of its own: record it here.",
    maternity:
      "Paid by the state’s insurance: 12 weeks a year for the pregnancy, the birth and bonding together, and up to 4 more for complications of pregnancy or childbirth. Everyone has the 16 here.",
    paternity:
      "Paid by the state’s insurance: 12 weeks to bond with a child, by birth, adoption or fostering.",
  },
  sources: [
    {
      url: `${legislature}/sb20-205`,
      what: "SB20-205, the Healthy Families and Workplaces Act, in the legislature’s summary: an hour for every 30 worked, 48 a year, used as it’s earned",
      kind: "official",
      checked: "2026-12-29",
    },
    {
      url: "https://www.sos.state.co.us/CCR/GenerateRulePdf.do?ruleVersionId=12405",
      what: "7 CCR 1103-7: how paid sick leave is earned and carries over, and more in a public health emergency",
      kind: "statute",
      checked: "2026-12-29",
    },
    {
      url: `${legislature}/sb23-017`,
      what: "SB23-017: paid sick leave is also for a death in the family",
      kind: "official",
      checked: "2026-12-29",
    },
    {
      url: "https://www.abetterbalance.org/family-leave-laws/colorado/",
      what: "A Better Balance on Colorado’s family and medical leave insurance: 12 weeks, 4 more for complications, and the job kept after 180 days",
      kind: "secondary",
      checked,
    },
    {
      url: `${legislature}/sb25-144`,
      what: "SB25-144: up to 12 more weeks while a child is in neonatal intensive care",
      kind: "official",
      checked,
    },
    {
      url: "https://www.foley.com/insights/publications/2025/12/colorado-adds-new-nicu-leave-under-famli-what-employers-should-know/",
      what: "A law firm on neonatal intensive care leave, from 1 January 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    givenAtOnce,
    "The statutes themselves couldn’t be opened. The figures are from the legislature’s summaries of the acts, the state’s rules and others’ guides.",
    "In a public health emergency everyone has more paid sick leave, up to 80 hours in all. Add it with an Adjustment if one is declared.",
    replacesMedicalLeave,
    "The state’s 12 weeks are one amount a year for illness, a child and family care together. Here Maternity and Paternity leave have their own.",
    "The job is only kept for someone employed 180 days. Here everyone has the leave.",
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    "Has a child in neonatal intensive care: add as many weeks as the child is there, up to 12, to their Maternity or Paternity leave with an Adjustment.",
    needsMedicalLeave(12, "state or federal medical leave"),
    leaving(48),
    secondYear,
  ],
};
