import {
  casualLeave,
  earnedLeave,
  giveCasualLeave,
  nothingElse,
  replacesSickness,
  sickLeave,
} from "../indian-settings.ts";
import { leavesWithDays, yearsDaysCut } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Himachal Pradesh’s law adds to India’s. */
export const himachalPradesh: RegionTemplate = {
  country: "IN",
  region: "IN-HP",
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
      url: "https://prsindia.org/files/bills_acts/acts_states/himachal-pradesh/1970/1970HP10.pdf",
      what: "Himachal Pradesh Shops and Commercial Establishments Act 1969, ss.1 to 3, 14 to 16, with Act 3 of 2026: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/himachal-pradesh/1970/1970HP7.pdf",
      what: "Himachal Pradesh Industrial Establishments Act 1969, ss.2, 4, 5, 13: the same body’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://factohr.com/himachal-pradesh-shops-and-establishments-act/",
      what: "An HR firm, which agrees on leave and on small employers",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Act has a Worker earn a day of Annual leave for every 20 in employment, weekly days off and leave among them, which is 18 in a whole year. Here everyone earns a flat 18 through the year.",
    casualLeave(7),
    "The Act covers shops and commercial establishments of any size, managers among them, in the places it has been extended to. It leaves out government offices, transport, the post and utilities, lawyers’ offices, factories and work that’s by its nature intermittent.",
    replacesSickness,
    yearsDaysCut("Sickness"),
    "The Act began with Shimla and other towns, and reaches elsewhere where a notice says so. How far wasn’t checked.",
    nothingElse,
  ],
  forEachWorker: [
    giveCasualLeave(7),
    leavesWithDays("Sickness"),
    "Is under 18: a day comes for every 15 in employment, 24 a year, so add 6 days of Annual leave each Leave year with an Adjustment. Up to 40 days carry over, not 30, so add what the cap cuts off too.",
    "Works in a factory or on a plantation, so under the Act of 1969 for industrial establishments: the law gives them 14 days of sick leave at half pay, not 7, though none is paid to someone with Employees’ State Insurance sickness benefit. Add 7 days to their Sickness each Leave year with an Adjustment. Managers and supervisors aren’t under that Act.",
  ],
};
