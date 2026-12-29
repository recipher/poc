import {
  earnedByDaysWorked,
  earnedLeave,
  nothingElse,
  replacesSickness,
  sickLeave,
} from "../indian-settings.ts";
import { leavesWithDays, yearsDaysCut } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Karnataka’s law adds to India’s. */
export const karnataka: RegionTemplate = {
  country: "IN",
  region: "IN-KA",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(15, 45, { byDaysWorked: true }),
      sickness: sickLeave(12),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "A day for every 20 worked, as India’s own template has, but nobody need work 180 days first, and up to 45 carry over, not 30.",
    sickness:
      "Up to 12 days for each 12 months’ service, on full pay, from the first year.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/karnataka/1962/1962KA8.pdf",
      what: "Karnataka Shops and Commercial Establishments Act 1961, ss.3, 14 to 20, with amendments to Act 38 of 2026: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://leglobal.law/2026/10/28/key-changes-introduced-by-the-karnataka-shops-and-commercial-establishments-amendment-act-2026/",
      what: "A law firm network on the amendment of 2026, and registering under the Code",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.khaitanco.com/sites/default/files/2025-11/ERGO%20-%20Karnataka%20Menstrual%20Leave%20Policy%202025%20-%2028%20Nov%202025.pdf",
      what: "A law firm on the order for menstrual leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://leglobal.law/2026/04/21/india-karnataka-high-court-directs-the-implementation-of-the-menstrual-leave-policy/",
      what: "A law firm network: the High Court upheld that order",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    earnedByDaysWorked(20, 15),
    "The Act’s 12 days are for sickness, an accident or any other reasonable cause, one amount for all. Here they’re all Sickness: record other causes as Sickness too, or agree them apart.",
    "The Act covers shops and commercial establishments of any size, IT firms among them. Since 4 September 2026 it leaves out those of 10 or more workers registered under the Occupational Safety Code, who owe only what India’s own template gives. A law firm says there’s no way to register yet. It leaves out managers, banks, care homes and work that’s by its nature intermittent.",
    replacesSickness,
    yearsDaysCut("Sickness"),
    "The government’s order for menstrual leave was read only in others’ summaries. Whether an order can bind private employers is questioned.",
    nothingElse,
  ],
  forEachWorker: [
    leavesWithDays("Sickness"),
    "Has Annual leave refused with over 45 days unused: add what the cap cuts off with an Adjustment, as refused leave carries over without limit.",
    "Is under 18: a day comes for every 15 worked, so add 5 days of Annual leave each Leave year with an Adjustment.",
    "Is a woman aged 18 to 52: a government order of 2025 gives a paid day a month for menstruation. Add a Type for it to this Policy, 12 days a Leave year, none carried over.",
  ],
};
