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

/** What Goa’s law adds to India’s. */
export const goa: RegionTemplate = {
  country: "IN",
  region: "IN-GA",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(15, 45, { byDaysWorked: false }),
      sickness: sickLeave(9),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "15 days a year, as India’s own template has, but up to 45 carry over, not 30. Holidays in the leave aren’t charged.",
    sickness:
      "9 days a calendar year on full pay, from the first day, and lost at its end.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/goa/2025/Act23of2025GA.pdf",
      what: "Goa Shops and Establishments Act 2025, ss.1 to 3, 20, 43: PRS Legislative Research’s copy of the gazette",
      kind: "statute",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/goa/2026/Act19of2026GA.pdf",
      what: "Goa Act 19 of 2026, which amends it",
      kind: "statute",
      checked,
    },
    {
      url: "https://teamleaseregtech.com/updates/article/61401/govt-of-goa-issued-a-notification-regarding-the-enforcement-of-the-goa/",
      what: "A compliance firm: the Act in force from 16 November 2026",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.corpseed.com/law-update/goa-shops-and-establishments-rules",
      what: "A compliance firm on the Rules under it",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    givenAfter("240 days’ work in a calendar year"),
    casualLeave(6),
    "The Act, of 2025, covers establishments of 20 or more workers as it was made, but no manager, nor anyone paid over 24,000 rupees a month. Amendments of 2026 take away all three limits, and whether they’re in force wasn’t settled.",
    replacesSickness,
    yearsDaysCut("Sickness"),
    "The notice that started the Act couldn’t be opened, so its date is from commentary.",
    nothingElse,
  ],
  forEachWorker: [giveCasualLeave(6), leavesWithDays("Sickness")],
};
