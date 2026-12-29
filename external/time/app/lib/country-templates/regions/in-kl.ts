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

/** What Kerala’s law adds to India’s. */
export const kerala: RegionTemplate = {
  country: "IN",
  region: "IN-KL",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      sickness: sickLeave(12),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Up to 12 days for each 12 months’ service, on full pay, from the first year.",
  },
  sources: [
    {
      url: "https://www.casemine.com/act/in/5a9ccd1c4a93265347812871",
      what: "Kerala Shops and Commercial Establishments Act 1960, ss.1, 3, 13 to 16: Casemine’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://factohr.com/leave-rules-in-kerala/",
      what: "An HR firm: no change in 2025 or 2026",
      kind: "secondary",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/bills_states/kerala/2026/Bill38-2026KL.pdf",
      what: "A Bill of November 2026, on night work alone",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    casualLeave(12),
    "The Act covers shops and commercial establishments of any size, offices among them, where it applies. It leaves out managers, work that’s mainly travelling, and canvassers and caretakers who aren’t on the muster roll.",
    replacesSickness,
    yearsDaysCut("Sickness"),
    "Its own annual leave is 12 days, less than India’s own template gives, so that’s left to the Country’s.",
    nothingElse,
  ],
  forEachWorker: [
    giveCasualLeave(12),
    leavesWithDays("Sickness"),
    "Is sterilised: the law gives a man 6 days and a woman 14. Agree it apart.",
  ],
};
