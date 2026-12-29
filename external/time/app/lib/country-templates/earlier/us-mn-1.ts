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

const statutes = "https://www.revisor.mn.gov/statutes/cite";

/** What Minnesota's law adds to the USA's. */
export const minnesota: RegionTemplate = {
  country: "US",
  region: "US-MN",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      // 80 hours given at once need no carry over.
      sickness: hoursEachYear(80),
      // Medical and family leave together, the most in a year.
      maternity: weeksForAChild(20, 40),
      paternity: weeksForAChild(12, 12),
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Earned sick and safe time, for their own health or their family’s, and for a death in the family. A Worker earns an hour for every 30 worked, up to 48 a year, and may have 80 saved. An employer may give 80 at the start of each year instead, as here, and nothing carries over. If you pay for the hours left at the end of a year, 48 are enough: change the Allowance.",
    maternity:
      "Paid by the state’s insurance: 12 weeks of medical leave while they can’t work, and 12 to bond with the child, 20 a year at most together.",
    paternity:
      "Paid by the state’s insurance: 12 weeks to bond with a child, by birth, adoption or fostering.",
  },
  sources: [
    {
      url: `${statutes}/181.9446`,
      what: "181.9446: an hour for every 30 worked, 48 a year, 80 in all, and giving 48 or 80 at once",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}/181.9447`,
      what: "181.9447: what it’s for, funerals among them",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}/268B.04`,
      what: "268B.04: 12 weeks of medical leave, 12 of family leave, 20 in all",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}/268B.09`,
      what: "268B.09: the job is kept",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}/181.941`,
      what: "181.941: 12 weeks for a pregnancy or a new child, from every employer",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}/181.947`,
      what: "181.947: 10 days for a family member injured or killed on active service",
      kind: "statute",
      checked: "2026-12-29",
    },
    {
      url: "https://nationalpartnership.org/wp-content/uploads/2023/02/paid-sick-days-statutes.pdf",
      what: "National Partnership for Women & Families, July 2026: cities with sick leave laws of their own",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Minneapolis, St Paul and other cities have sick leave laws of their own, which may give more. An Account Policy for Minnesota is the place for them.",
    givenAtOnce,
    replacesMedicalLeave,
    "The weeks are one amount a year for illness, a child and family care together. Here Maternity and Paternity leave have their own.",
    "The job is only kept for someone employed 90 days. Here everyone has the leave.",
    "Ten days unpaid when a family member is injured or killed on active service isn’t here, as it’s for more than a death.",
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    "Has a family member injured or killed on active service: agree to up to 10 days unpaid.",
    needsMedicalLeave(12, "state or federal medical leave"),
    leaving(80),
    secondYear,
  ],
};
