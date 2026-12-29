import {
  earnedLeave,
  givenAfter,
  nothingElse,
  replacesSickness,
  sickLeave,
} from "../indian-settings.ts";
import { leavesWithDays, yearsDaysCut } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Delhi’s law adds to India’s. */
export const delhi: RegionTemplate = {
  country: "IN",
  region: "IN-DL",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(15, 45, { byDaysWorked: false }),
      sickness: sickLeave(12),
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
      "12 days a year for sickness and casual leave together, one amount for both. A joiner’s come a day for each month in their first year, where here they have all 12 at once. None carries over.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/delhi/1954/1954Delhi7.pdf",
      what: "Delhi Shops and Establishments Act 1954, ss.1, 4, 22, 23, with Act 3 of 2026: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://labour.delhi.gov.in/labour/punjab-industrial-establishment-act-1965-0",
      what: "Delhi’s labour department on the Act of 1965 for factories",
      kind: "official",
      checked,
    },
    {
      url: "https://factohr.com/delhi-shops-and-establishments-act/",
      what: "An HR firm: the amendment of 2026 has yet to start",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.sgcms.com/regulatory-updates/delhi-shops-establishments-amendment-act-2026/",
      what: "A compliance firm that says it has started",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    givenAfter(
      "12 months’ employment, with 5 days for each 4 months of the first",
    ),
    "The Act’s 12 days are for sickness or casual leave, one amount for both. Here they’re all Sickness: record casual leave as Sickness too, or agree it apart.",
    "The Act covers every shop, commercial establishment, hotel, restaurant and place of entertainment, of any size, managers among them, but no factory. An amendment of 2026 would limit it to 20 employees or more from a date to be announced, and no announcement was found.",
    replacesSickness,
    yearsDaysCut("Sickness"),
    "Establishments the Act’s Schedule exempts from some of its sections weren’t all checked.",
    nothingElse,
  ],
  forEachWorker: [
    leavesWithDays("Sickness"),
    "Is a watchman or caretaker exempted from the Act’s rules on hours: the law gives 30 days of Annual leave, so add 15 each Leave year with an Adjustment. It lets three years’ leave build up, so add what the cap of 45 cuts off too.",
    "Works in a factory: the Act of 1965 gives them 14 days of sick leave at half pay and 7 of casual leave, though no sick pay to someone with Employees’ State Insurance sickness benefit. Add 9 days to their Sickness each Leave year with an Adjustment, to hold both.",
  ],
};
