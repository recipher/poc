import {
  casualLeave,
  earnedLeave,
  giveCasualLeave,
  nothingElse,
  replacesSickness,
  sickLeave,
  smallerEmployers,
} from "../indian-settings.ts";
import { leavesWithDays, yearsDaysCut } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Chandigarh’s law adds to India’s. */
export const chandigarh: RegionTemplate = {
  country: "IN",
  region: "IN-CH",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(18, 30, { byDaysWorked: false }),
      sickness: sickLeave(7),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "A day for every 20 in employment, not only those worked, so 18 a year by our own arithmetic, where India’s own template gives 15. Up to 30 days carry over.",
    sickness:
      "7 days a year on full pay, whole from the start of the year. The Act’s year starts on 1 April, and the Leave year here is the Country’s.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/punjab/1958/1958PB15.pdf",
      what: "Punjab Shops and Commercial Establishments Act 1958, ss.1 to 3, 14 to 16, with Act 12 of 2025: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://simpliance.in/download/file/dXBsb2Fkcy9nb3Z0bm90aWZpY2F0aW9uL0FtZW5kbWVudCBub3RpZmljYXRpb24gdW5kZXIgUHVuamFiIFNob3BzIGFuZCBDb21tZXJjaWFsIEVzdGFibGlzaG1lbnRzIEFjdCwgMTk1OCBhcHBsaWNhYmxlIGZvciBDaGFuZGlnYXJoLnBkZg==",
      what: "Chandigarh’s gazette of 19 March 2026, that Punjab’s amendment of 2025 applies there: Simpliance’s copy",
      kind: "official",
      checked,
    },
    {
      url: "https://ascent-hr.com/notification/extension-of-the-punjab-shops-commercial-establishments-amendment-act-2025-to-chandigarh/",
      what: "An HR firm on the same",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Act has a Worker earn a day of Annual leave for every 20 in employment, weekly days off and leave among them, which is 18 in a whole year. Here everyone earns a flat 18 through the year.",
    casualLeave(7),
    "The Act, Punjab’s as it applies in Chandigarh, covers shops and commercial establishments of 20 or more workers, managers among them. It leaves out government offices, transport, the post and utilities, lawyers’ offices, factories and work that’s by its nature intermittent.",
    smallerEmployers,
    replacesSickness,
    yearsDaysCut("Sickness"),
    "The Home Ministry’s notice that brings in Punjab’s amendment couldn’t be opened. Chandigarh’s own gazette recites it.",
    "Whether Punjab’s Act of 1965 for factories, with 14 days of sick leave at half pay, applies in Chandigarh wasn’t found, so it isn’t here.",
    nothingElse,
  ],
  forEachWorker: [
    giveCasualLeave(7),
    leavesWithDays("Sickness"),
    "Is under 18: a day comes for every 15 in employment, 24 a year, so add 6 days of Annual leave each Leave year with an Adjustment. Up to 40 days carry over, not 30, so add what the cap cuts off too.",
  ],
};
