import {
  casualLeave,
  earnedByDaysEmployed,
  earnedLeave,
  giveCasualLeave,
  nothingElse,
  replacesSickness,
  sickLeave,
  smallerEmployers,
  underEighteen,
} from "../indian-settings.ts";
import { leavesWithDays, yearsDaysCut } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Haryana’s law adds to India’s. */
export const haryana: RegionTemplate = {
  country: "IN",
  region: "IN-HR",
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
      url: "https://prsindia.org/files/bills_acts/acts_states/haryana/1958/1958HR15.pdf",
      what: "Haryana Shops and Commercial Establishments Act 1958, ss.2, 3, 14 to 16, with Acts 21 of 2004 and 13 of 2026: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/haryana/1965/1965HR14.pdf",
      what: "The Act of 1965 for industrial establishments, ss.2, 4, 5, 13: the same body’s copy",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    earnedByDaysEmployed,
    casualLeave(7),
    "The Act covers shops and commercial establishments of 20 or more workers, managers among them. It leaves out government offices, transport, the post and utilities, lawyers’ offices, factories and work that’s by its nature intermittent.",
    smallerEmployers,
    replacesSickness,
    yearsDaysCut("Sickness"),
    "Haryana’s labour department’s own copies couldn’t be opened. The copy read is an old printing with two amendments added, so one to its leave in between might not show.",
    nothingElse,
  ],
  forEachWorker: [
    giveCasualLeave(7),
    leavesWithDays("Sickness"),
    underEighteen,
    "Works in a factory or on a plantation, so under the Act of 1965 for industrial establishments: the law gives them 14 days of sick leave at half pay, not 7, though none is paid to someone with Employees’ State Insurance sickness benefit. Add 7 days to their Sickness each Leave year with an Adjustment.",
  ],
};
