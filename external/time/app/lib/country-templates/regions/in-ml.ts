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

/** What Meghalaya’s law adds to India’s. */
export const meghalaya: RegionTemplate = {
  country: "IN",
  region: "IN-ML",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(16, 30, { byDaysWorked: false }),
      sickness: sickLeave(12),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "16 days a year, where India’s own template gives 15. The Act lets 30 build up in all. Here 30 carry over, and the year’s 16 come on top.",
    sickness:
      "Up to 12 days for each 12 months’ service, on full pay, from the first year.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/meghalaya/2004/2004MG4.pdf",
      what: "Meghalaya Shops and Establishments Act 2003, ss.11, 13, 14, 29: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/bills_states/meghalaya/2025/LB84of2025MG.pdf",
      what: "The Bill of 2025 that amends it, but not its leave",
      kind: "official",
      checked,
    },
    {
      url: "https://teamleaseregtech.com/updates/article/49196/meghalaya-shops-and-establishments-amendment-act-2025/",
      what: "A compliance firm on that amendment",
      kind: "secondary",
      checked,
    },
    {
      url: "https://factohr.com/leave-rules-in-meghalaya/",
      what: "An HR firm: the same amounts",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    givenAfter("12 months’ service"),
    casualLeave(12),
    "The Act covers shops and establishments of any size. It leaves out managers and confidential staff, travellers, caretakers, messengers and watchmen, government offices, banks, transport, care homes, mines, and vegetable, meat and fish shops.",
    replacesSickness,
    yearsDaysCut("Sickness"),
    "The amendment of 2025 was read as a Bill and in a summary: the Act as made couldn’t be opened.",
    nothingElse,
  ],
  forEachWorker: [
    giveCasualLeave(12),
    leavesWithDays("Sickness"),
    "Observes a religious ceremony: the law lets them be absent up to three days a year for one. Agree it apart.",
  ],
};
