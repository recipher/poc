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

/** What Nagaland’s law adds to India’s. */
export const nagaland: RegionTemplate = {
  country: "IN",
  region: "IN-NL",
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
      "16 days a year, where India’s own template gives 15. Weekly days off and Holidays in it aren’t charged. The Act lets 30 build up in all. Here 30 carry over, and the year’s 16 come on top.",
    sickness:
      "Up to 12 days for each 12 months’ service, on full pay, from the first year.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/bills_states/nagaland/2026/Leg5of2026NG.pdf",
      what: "The First Amendment Bill of 2025, which sets out the whole Act, ss.1, 3, 12, 13: PRS Legislative Research’s copy",
      kind: "official",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/bills_states/nagaland/2026/Ord3of2026NG.pdf",
      what: "The Ordinance of October 2026, on which shops are covered",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.nagaland.gov.in/storage/PostFiles/The-Nagaland-Shops-and-Establishments-Act-1982.pdf",
      what: "Nagaland Shops and Establishments Act 1982",
      kind: "statute",
      checked,
    },
    {
      url: "https://ipr.nagaland.gov.in/node/19930",
      what: "The state’s information department: the amendment passed",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    givenAfter("12 months’ service"),
    casualLeave(12),
    "The Act covers shops and establishments of 20 or more employees. It leaves out managers and confidential staff, travellers, messengers and watchmen, government offices, banks, transport, hotels with rooms, care homes and mines.",
    smallerEmployers,
    replacesSickness,
    yearsDaysCut("Sickness"),
    "The amendment of 2025 was read as the Bill, not as gazetted. The Ordinance of October 2026 lapses unless an Act replaces it, but it doesn’t touch leave.",
    nothingElse,
  ],
  forEachWorker: [
    giveCasualLeave(12),
    leavesWithDays("Sickness"),
    "Observes a religious ceremony: the law lets them be absent up to three days a year for one. Agree it apart.",
  ],
};
