import {
  casualLeave,
  earnedLeave,
  giveCasualLeave,
  givenAfter,
  nothingElse,
  replacesSickness,
  sickLeave,
  smallerEmployers,
} from "../indian-settings.ts";
import { leavesWithDays, yearsDaysCut } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Tripura’s law adds to India’s. */
export const tripura: RegionTemplate = {
  country: "IN",
  region: "IN-TR",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(15, 56, { byDaysWorked: false }),
      sickness: sickLeave(14, { cap: 98 }),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "15 days a year, as India’s own template has, but up to 56 carry over, not 30.",
    sickness:
      "14 days a year on half pay, with a medical certificate. 112 may build up in all, so up to 98 carry over.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/tripura/1970/1970TRIPURA8.pdf",
      what: "Tripura Shops and Establishments Act 1970, ss.1, 4, 11, 12, with amendments to Act 11 of 2025: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/tripura/2026/Act14of2026TR.pdf",
      what: "Act 14 of 2026, which leaves its leave as it was",
      kind: "statute",
      checked,
    },
    {
      url: "https://thc.nic.in/Tripura%20State%20Lagislation%20Acts/Shops%20&%20Establishment%20Act,1970,%20Tripura%20As%20amended%20upto%205th%20amendment%20dt.24.05.2021.pdf",
      what: "The Act to 2021: Tripura High Court’s copy",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    givenAfter("each completed year’s service, with 5 days for each 4 months"),
    casualLeave(12),
    "The Act covers shops and establishments of 20 or more persons, managers among them unless a notice exempts them, and none was found. It leaves out government offices, the Reserve Bank, railways, transport, utilities and care homes.",
    smallerEmployers,
    replacesSickness,
    yearsDaysCut("Sickness"),
    "The Act pays sick leave at half pay. Time counts the days and not the pay, so agree that apart.",
    nothingElse,
  ],
  forEachWorker: [
    giveCasualLeave(12, ", at least one for each completed month"),
    leavesWithDays("Sickness"),
  ],
};
