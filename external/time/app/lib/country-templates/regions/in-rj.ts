import {
  earnedByDaysWorked,
  earnedLeave,
  nothingElse,
} from "../indian-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Rajasthan’s law adds to India’s. */
export const rajasthan: RegionTemplate = {
  country: "IN",
  region: "IN-RJ",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(25, 30, { byDaysWorked: true }),
      sickness: "none",
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "A day for every 12 worked. 25 is what a six-day week gives, by our own arithmetic, and five days a week give 21 or 22. The Act asks for 240 days’ work in a calendar year, and gives the leave in the next. Holidays in it aren’t charged. Up to 30 carry over.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/rajasthan/1958/Act31of1958RJ.pdf",
      what: "Rajasthan Shops and Commercial Establishments Act 1958, ss.2, 3, 13 to 16, 19, with Act 5 of 2026: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/bills_states/rajasthan/2026/Bill5of2026RJ.pdf",
      what: "The Bill for the amendment of 2026, and why it was made",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    earnedByDaysWorked(12, 25),
    "The Act covers shops and commercial establishments of any size, managers among them. It leaves out government and Reserve Bank offices, care homes and work that’s by its nature intermittent.",
    "The Act gives no sick or casual leave, whatever some guides say. Annual leave may be taken for illness without the usual notice.",
    "Notices that exempt a kind of establishment weren’t found.",
    nothingElse,
  ],
  forEachWorker: [
    "Has Annual leave refused with over 30 days unused: add what the cap cuts off with an Adjustment, as refused leave carries over without limit.",
  ],
};
