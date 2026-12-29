import {
  casualLeave,
  giveCasualLeave,
  sickLeave,
  smallerEmployers,
} from "../indian-settings.ts";
import { leavesWithDays, yearsDaysCut } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Mizoram’s law adds to India’s. */
export const mizoram: RegionTemplate = {
  country: "IN",
  region: "IN-MZ",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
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
    sickness:
      "12 days a year after 12 months’ service, with a medical certificate, by two HR firms’ tables. What it pays wasn’t found.",
  },
  sources: [
    {
      url: "https://factohr.com/leave-rules-in-mizoram/",
      what: "An HR firm: 15 days of annual leave, 12 of sick leave and 8 of casual leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.simpliance.in/leave-detail/mizoram",
      what: "A compliance firm: the same, after 12 months",
      kind: "secondary",
      checked,
    },
    {
      url: "https://elion.co.in/wp-content/uploads/2024/09/mizoram-shops-and-establishments-acts-and-rules.pdf",
      what: "The Rules of 2011, rr.22 to 27, which give no amounts",
      kind: "statute",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/bills_states/mizoram/2023/Billno64of2023MZ.pdf",
      what: "The Bill of 2023, which quotes the Act’s 5 workers",
      kind: "official",
      checked,
    },
    {
      url: "https://pcsmgmt.com/state/mizoram/",
      what: "An HR firm that says otherwise of annual and casual leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    casualLeave(8),
    "The Act covers shops and establishments of 5 or more workers, by a Bill of 2023 that quotes it. That Bill would make it 10, and whether it’s in force wasn’t found, nor whether managers are left out.",
    smallerEmployers,
    yearsDaysCut("Sickness"),
    "Sickness counts here, where India’s own template only records it. Whether the Act gives paternity, bereavement or marriage leave couldn’t be told, so those are left to the Country’s.",
    "The Mizoram Shops and Establishments Act 2010 itself couldn’t be found. All its amounts here are others’, so check them before adopting this.",
    "Its own annual leave is 15 days, with 30 to carry over, as India’s own template gives, so that’s left to the Country’s.",
  ],
  forEachWorker: [giveCasualLeave(8), leavesWithDays("Sickness")],
};
