import {
  casualLeave,
  giveCasualLeave,
  nothingElse,
  replacesSickness,
  sickLeave,
} from "../indian-settings.ts";
import { leavesWithDays, yearsDaysCut } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What West Bengal’s law adds to India’s. */
export const westBengal: RegionTemplate = {
  country: "IN",
  region: "IN-WB",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      sickness: sickLeave(14, { cap: 42 }),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "14 days a year on half pay, with a medical certificate. 56 may build up in all, so up to 42 carry over.",
  },
  sources: [
    {
      url: "https://www.casemine.com/act/in/5a9cce624a932653478134d2",
      what: "West Bengal Shops and Establishments Act 1963, ss.4, 11, 12: Casemine’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/west-bengal/1963/1963WB13.pdf",
      what: "The same: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.legitquest.com/act/west-bengal-shops-and-establishments-rules-1964/B3DA",
      what: "The Rules of 1964, rr.22 to 29: Legitquest’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/bills_states/west-bengal/2026/Bill37of2026WB.pdf",
      what: "The Bill of December 2026",
      kind: "official",
      checked,
    },
    {
      url: "https://factohr.com/west-bengal-shops-and-establishments-act/",
      what: "An HR firm: the Bill passed and isn’t in force",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    casualLeave(10),
    "The Act covers shops and establishments of any size, managers among them unless a notice exempts them, and none was found. It leaves out government offices, the Reserve Bank, railways, transport, utilities and care homes. A Bill passed on 7 December 2026 would limit it to fewer than 10 persons, and no notice that it has started was found.",
    replacesSickness,
    yearsDaysCut("Sickness"),
    "The Act pays sick leave at half pay. Time counts the days and not the pay, so agree that apart.",
    "Its own annual leave is 14 days with 28 to carry over, less than India’s own template gives, so that’s left to the Country’s.",
    "The labour department’s notices couldn’t be opened, one of which may start the Bill.",
    nothingElse,
  ],
  forEachWorker: [giveCasualLeave(10), leavesWithDays("Sickness")],
};
