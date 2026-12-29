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

/** What Uttar Pradesh’s law adds to India’s. */
export const uttarPradesh: RegionTemplate = {
  country: "IN",
  region: "IN-UP",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(15, 45, { byDaysWorked: false }),
      sickness: sickLeave(15, {
        after: { length: 6, unit: "months", variant: "creditedAtEnd" },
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
      "15 days a calendar year on full pay, after 6 months’ employment.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/uttar-pradesh/1962/1962UP26.pdf",
      what: "Uttar Pradesh’s shops and commercial establishments Act of 1962, ss.2, 3, 9 to 14, with amendments to Act 12 of 2026: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://cdnbbsr.s3waas.gov.in/s36547884cea64550284728eb26b0947ef/uploads/2025/04/202504141511261401.pdf",
      what: "The Rules of 1963 under it, rule 10, on casual and sick leave",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    givenAfter("12 months’ employment"),
    casualLeave(10),
    "The Act covers shops and commercial establishments of 20 or more employees, consultants, service providers and delivery platforms among them. It leaves out managers and supervisors, up to a tenth of the staff, government offices and work that’s by its nature intermittent.",
    smallerEmployers,
    replacesSickness,
    yearsDaysCut("Sickness"),
    "Whether rule 10, which says how casual leave comes, has been amended since the copy read wasn’t found.",
    nothingElse,
  ],
  forEachWorker: [
    giveCasualLeave(10, ", a day for each month so far"),
    leavesWithDays("Sickness"),
    "Is a watchman or caretaker: the law gives 60 days of Annual leave, so add 45 each Leave year with an Adjustment.",
  ],
};
