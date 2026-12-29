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

/** What Sikkim’s law adds to India’s. */
export const sikkim: RegionTemplate = {
  country: "IN",
  region: "IN-SK",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(20, 60, { byDaysWorked: false }),
      sickness: sickLeave(12),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "20 days a year, where India’s own template gives 15. The Act lets 60 build up in all. Here 60 carry over, not 30, and the year’s 20 come on top.",
    sickness:
      "Up to 12 days for each 12 months’ service, on full pay, from the first year.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/sikkim/1983/1983SK6.pdf",
      what: "Sikkim Shops and Commercial Establishments Act 1983, ss.4, 38 to 42, 49, 51: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://ascent-hr.com/notification/applicability-of-sikkim-shops-and-commercial-establishments-act-1983/",
      what: "An HR firm: 20 employees or fewer are exempt",
      kind: "secondary",
      checked,
    },
    {
      url: "https://simpliance.in/India/LEI/govt_notification/sikkim/exemption-notification-under-sikkim-shops-and-commercial-establishments-act-1983-8726",
      what: "A compliance firm: that notice’s number and date",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.simpliance.in/leave-detail/sikkim",
      what: "The same firm: the same amounts",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    givenAfter("12 months’ service"),
    casualLeave(12),
    "The Act covers shops and commercial establishments of more than 20 employees since December 2025, managers among them. It leaves out travellers, watchmen and caretakers, government offices, care homes, motor transport and lawyers’ offices.",
    smallerEmployers,
    replacesSickness,
    yearsDaysCut("Sickness"),
    "The notice that exempts 20 employees or fewer couldn’t be opened. Two firms agree on it.",
    nothingElse,
  ],
  forEachWorker: [
    giveCasualLeave(12),
    leavesWithDays("Sickness"),
    "Has a miscarriage: the Act gives six weeks. Agree them apart, or add a Type for them to this Policy.",
    "Is sterilised: the law gives a man 6 days and a woman 14. Agree it apart.",
  ],
};
