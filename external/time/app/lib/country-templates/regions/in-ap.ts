import {
  casualLeave,
  earnedLeave,
  giveCasualLeave,
  givenAfter,
  nothingElse,
  replacesSickness,
  sickLeave,
} from "../indian-settings.ts";
import { leavesWithDays, yearsDaysCut } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Andhra Pradesh’s law adds to India’s. */
export const andhraPradesh: RegionTemplate = {
  country: "IN",
  region: "IN-AP",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(15, 60, { byDaysWorked: false }),
      sickness: sickLeave(12),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "15 days a year, as India’s own template has. The Act lets 60 build up in all. Here 60 carry over, not 30, and the year’s 15 come on top. 8 days may be cashed in.",
    sickness:
      "Up to 12 days for each 12 months’ service, on full pay, from the first year.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/andhra-pradesh/1988/1988AP20.pdf",
      what: "Andhra Pradesh Shops and Establishments Act 1988, ss.24, 25, 30 to 33, 73, with Act 17 of 2025: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://factohr.com/andhra-pradesh-shops-and-establishments-act/",
      what: "An HR firm: the amendment of 2025 in force from 3 November 2025",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.indialaw.in/blog/civil/andhra-pradesh-it-ites-sector-shops-act/",
      what: "A law firm on which sections IT firms are exempt from",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    givenAfter("240 days’ service in 12 months"),
    casualLeave(12),
    "The Act covers everyone in a shop or commercial establishment. One of fewer than 20 workers is let off most of it, but not its leave, nor are IT firms by the exemption they have. It leaves out managers, by what Telangana’s copy of the same Act says.",
    replacesSickness,
    yearsDaysCut("Sickness"),
    "The page of the Act on managers is missing from the copy read, and the order for IT firms couldn’t be opened.",
    nothingElse,
  ],
  forEachWorker: [
    giveCasualLeave(12),
    leavesWithDays("Sickness"),
    "Has a vasectomy or tubectomy after 6 months’ service: the law gives up to 6 days once. Agree it apart.",
  ],
};
