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

/** What the Andaman and Nicobar Islands’s law adds to India’s. */
export const andamanAndNicobarIslands: RegionTemplate = {
  country: "IN",
  region: "IN-AN",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(15, 45, { byDaysWorked: false }),
      sickness: sickLeave(12, {
        after: { length: 12, unit: "months", variant: "creditedAtEnd" },
      }),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "15 days a year, as India’s own template has. The Act lets 45 build up in all. Here 45 carry over, not 30, and the year’s 15 come on top.",
    sickness:
      "Up to 12 days a year on full pay, after the first 12 months’ service.",
  },
  sources: [
    {
      url: "https://www.lawrbit.com/wp-content/uploads/2020/08/andama-and-nicobar-islands-shops-and-establishments-acts-and-rules.pdf",
      what: "Andaman and Nicobar Islands Shops and Establishments Regulation 2004, ss.3, 14 to 16, and rule 9: Lawrbit’s copy of 2020",
      kind: "statute",
      checked,
    },
    {
      url: "https://egazette.gov.in/WriteReadData/2025/267836.pdf",
      what: "Regulation 10 of 2025: 20 persons",
      kind: "statute",
      checked,
    },
    {
      url: "https://thewaveandaman.com/andaman-nicobar-shops-establishments-amendment-2025/",
      what: "A local newspaper: that in force from 21 November 2025",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.sgcms.com/regulatory-updates/andaman-and-nicobar-islands-shops-and-establishments-amendment-rules-2026/",
      what: "A compliance firm on the Rules of 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    givenAfter("240 days’ service in 12 months"),
    casualLeave(12),
    "The Act, a Regulation of 2004, covers establishments of 20 or more persons, now or on any day in the last 12 months. It leaves out managers, care homes, small legal and medical offices and work that’s by its nature intermittent.",
    smallerEmployers,
    replacesSickness,
    yearsDaysCut("Sickness"),
    "The notice that started the amendment of 2025 couldn’t be opened, so its date is a newspaper’s.",
    nothingElse,
  ],
  forEachWorker: [
    giveCasualLeave(12, ", after their first 12 months"),
    leavesWithDays("Sickness"),
  ],
};
