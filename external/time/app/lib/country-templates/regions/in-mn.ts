import {
  casualLeave,
  earnedByDaysWorked,
  earnedLeave,
  giveCasualLeave,
  nothingElse,
  smallerEmployers,
} from "../indian-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Manipur’s law adds to India’s. */
export const manipur: RegionTemplate = {
  country: "IN",
  region: "IN-MN",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(15, 45, { byDaysWorked: true }),
      sickness: "none",
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "A day for every 20 worked, as India’s own template has, but up to 45 carry over, not 30. The Act asks for 240 days’ work in a calendar year, and gives the leave in the next. Holidays in it aren’t charged.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/manipur/2023/Act9of2023Manipur.pdf",
      what: "Manipur Shops and Establishments Act 2021, ss.1, 3, 11, 33: PRS Legislative Research’s copy of the gazette",
      kind: "statute",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/bills_states/manipur/2026/Bill14of2026MN.pdf",
      what: "A Bill of 2026 that amends it, on registration alone",
      kind: "official",
      checked,
    },
    {
      url: "https://www.legal500.com/intelligence/india/employment-and-hr/employment-law-update-sep-oct-2026",
      what: "A legal directory on licensing in 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    earnedByDaysWorked(20, 15),
    casualLeave(8),
    "The Act covers shops and establishments of 10 or more workers. It leaves out managers, supervisors and confidential staff, government offices, care homes and work that’s by its nature intermittent.",
    smallerEmployers,
    "The Act gives no sick leave. Guides that say 12 days give the Act of 1972, which it repealed.",
    nothingElse,
  ],
  forEachWorker: [giveCasualLeave(8, ", credited each quarter")],
};
