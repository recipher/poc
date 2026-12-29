import type { RegionTemplate } from "../template.ts";
import {
  cutForLeavers,
  givenAtOnce,
  hoursEachYear,
  leaving,
  otherLeaveNotChecked,
  replacesMedicalLeave,
  needsMedicalLeave,
} from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** What New Mexico's law adds to the USA's. */
export const newMexico: RegionTemplate = {
  country: "US",
  region: "US-NM",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      // What carries over never raises what may be used in a year.
      sickness: hoursEachYear(64),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Earned sick leave, for their own health or their family’s: an hour for every 30 worked, up to 64 a year, to use as it’s earned.",
  },
  sources: [
    {
      url: "https://www.law.cornell.edu/regulations/new-mexico/N-M-Admin-Code-SS-11.1.6.8",
      what: "NMAC 11.1.6.8: giving it at once, and 64 hours to carry over",
      kind: "statute",
      checked: "2026-12-29",
    },
    {
      url: "https://taxnews.ey.com/news/2021-0900-new-mexico-requires-employers-provide-paid-leave-effective-july-1-2022",
      what: "An accounting firm on the Healthy Workplaces Act: an hour for every 30 worked, 64 a year",
      kind: "secondary",
      checked: "2026-12-29",
    },
    {
      url: "https://www.littler.com/news-analysis/asap/enchanting-look-new-mexicos-paid-sick-and-safe-leave-final-regulations-and-other",
      what: "A law firm on the final rules: how the state treats hours given at once",
      kind: "secondary",
      checked: "2026-12-29",
    },
    {
      url: "https://nationalpartnership.org/wp-content/uploads/2023/02/paid-sick-days-statutes.pdf",
      what: "National Partnership for Women & Families, July 2026: the same law as it’s now in force, and Bernalillo County’s own",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The state’s own sites refused us, so the act was read in others’ summaries. The rules were read.",
    "Bernalillo County has a paid leave law of its own. An Account Policy for New Mexico is the place for it.",
    givenAtOnce,
    "Up to 64 hours left at the end of a year carry over, but nobody need be let use over 64 in a year, so here none do.",
    replacesMedicalLeave,
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [needsMedicalLeave(), leaving(64)],
};
