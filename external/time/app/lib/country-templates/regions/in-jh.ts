import {
  casualLeave,
  earnedByDaysWorked,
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

/** What Jharkhand’s law adds to India’s. */
export const jharkhand: RegionTemplate = {
  country: "IN",
  region: "IN-JH",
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
      "A day for every 20 worked, as India’s own template has, but up to 45 carry over, not 30. The Act asks for 240 days’ work in a calendar year, and gives the leave in the next. Holidays in it aren’t charged.",
    sickness:
      "12 days a calendar year on half pay, with a medical certificate. None carries over.",
  },
  sources: [
    {
      url: "https://web.archive.org/web/2025id_/https://www.indiacode.nic.in/bitstream/123456789/7513/1/jharkhand_shopsandestablishment_act.pdf",
      what: "Jharkhand Shops and Establishments Act 1953, ss.1, 5, 16, 16A, 39A: India Code’s copy, archived",
      kind: "statute",
      checked,
    },
    {
      url: "https://factohr.com/jharkhand-shops-and-establishments-act/",
      what: "An HR firm: the Act still applies",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    earnedByDaysWorked(20, 15),
    casualLeave(12),
    "The Act, Bihar’s of 1953 as adapted here, covers shops and establishments of any size, mostly in towns it has been extended to. It leaves out government offices and, where there are more than five employees, managers and supervisors up to a tenth of them.",
    replacesSickness,
    yearsDaysCut("Sickness"),
    "The Act pays sick leave at half pay. Time counts the days and not the pay, so agree that apart.",
    nothingElse,
  ],
  forEachWorker: [
    giveCasualLeave(12),
    leavesWithDays("Sickness"),
    "Is a caretaker, guard or watchman: the law gives 45 days more on full pay for each 12 months served, so add 45 days of Annual leave each Leave year with an Adjustment.",
  ],
};
