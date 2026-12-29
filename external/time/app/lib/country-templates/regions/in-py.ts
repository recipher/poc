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

/** What Puducherry’s law adds to India’s. */
export const puducherry: RegionTemplate = {
  country: "IN",
  region: "IN-PY",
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
      "12 days for each 12 months’ service, on full pay, from the first year, only from employers still under the Act.",
  },
  sources: [
    {
      url: "https://styandptg.py.gov.in/2025/AUGUST/EXTRAORDINARYPART-II/1/67-PART-II%20dated%2019-08-2025.pdf",
      what: "The order that exempts employers of fewer than 50, August 2025",
      kind: "official",
      checked,
    },
    {
      url: "https://styandptg.py.gov.in/2026/MARCH/EXTRAORDINARYPART-I/045-PART-I%20dated%2015-03-2026.pdf",
      what: "The order that exempts employers registered under the Code, March 2026",
      kind: "official",
      checked,
    },
    {
      url: "https://www.lawrbit.com/wp-content/uploads/2020/08/pudducherry-shops-and-establishments-acts-and-rules-1.pdf",
      what: "Puducherry Shops and Establishments Act 1964, ss.4, 6, 28 to 30, 45: Lawrbit’s copy of 2020",
      kind: "statute",
      checked,
    },
    {
      url: "https://labour.py.gov.in/puducherry-shops-and-establishments-act-1964",
      what: "The Labour Department’s notices under the Act",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    casualLeave(12),
    "The Act covers few employers now: since August 2025 only those of 50 or more employees, and since March 2026 only those not registered under the Occupational Safety Code. It leaves out managers, travelling work, canvassers and caretakers.",
    replacesSickness,
    yearsDaysCut("Sickness"),
    "Other employers there owe only what India’s own template gives. Add this Policy only where an employer is under the Act.",
    "Its own annual leave is 12 days, less than India’s own template gives, so that’s left to the Country’s.",
    nothingElse,
  ],
  forEachWorker: [giveCasualLeave(12), leavesWithDays("Sickness")],
};
