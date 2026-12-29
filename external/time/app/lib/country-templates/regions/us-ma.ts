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

/** What Massachusetts' law adds to the USA's. */
export const massachusetts: RegionTemplate = {
  country: "US",
  region: "US-MA",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      // The 90th day itself is the first to take it.
      sickness: hoursEachYear(40, { wait: 89 }),
      // Medical and family leave together, the most in a year.
      maternity: weeksForAChild(26, 40),
      paternity: weeksForAChild(12, 12),
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Earned sick time, for their own health or their family’s: an hour for every 30 worked, up to 40 a year. A joiner may use it from their 90th day.",
    maternity:
      "Paid by the state’s insurance: up to 20 weeks of medical leave while they can’t work, and 12 to bond with the child, 26 a year at most together.",
    paternity:
      "Paid by the state’s insurance: 12 weeks to bond with a child, by birth, adoption or fostering.",
  },
  sources: [
    {
      url: "https://www.mass.gov/info-details/mass-general-laws-c149-ss-148c",
      what: "General Laws c. 149, s. 148C: 40 hours of sick time a year, the 90th day, and unpaid under 11 employees",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.mass.gov/info-details/paid-family-and-medical-leave-pfml-overview-and-benefits",
      what: "Department of Family and Medical Leave: 20 weeks of medical leave, 12 of family leave, 26 in all",
      kind: "official",
      checked,
    },
    {
      url: "https://web.archive.org/web/20261129110115/https://malegislature.gov/Laws/GeneralLaws/PartI/TitleXXII/Chapter175M/Section2",
      what: "General Laws c. 175M, s. 2, in an archive’s copy of November 2026: the same limits",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.law.cornell.edu/regulations/massachusetts/458-CMR-2-16",
      what: "458 CMR 2.16: the job is kept",
      kind: "statute",
      checked,
    },
    {
      url: "https://web.archive.org/web/20261129101720/https://malegislature.gov/Laws/GeneralLaws/PartI/TitleXXI/Chapter149/Section105D",
      what: "General Laws c. 149, s. 105D, in an archive’s copy of November 2026: 8 weeks of parental leave",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    givenAtOnce,
    "From employers of fewer than 11, sick time is unpaid.",
    replacesMedicalLeave,
    "The weeks are one amount a year for illness, a child and family care together. Here Maternity and Paternity leave have their own.",
    "Medical leave lasts only while a Worker is unable to work. Here the 26 weeks are one amount, however they’re split.",
    "The state’s parental leave of 8 weeks is within these, so it isn’t added.",
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    needsMedicalLeave(20, "state or federal medical leave"),
    leaving(40),
    secondYear,
  ],
};
