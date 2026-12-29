import {
  casualLeave,
  earnedByDaysWorked,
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

/** What Gujarat’s law adds to India’s. */
export const gujarat: RegionTemplate = {
  country: "IN",
  region: "IN-GJ",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(15, 63, { byDaysWorked: true }),
      sickness: sickLeave(7),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "A day for every 20 worked, as India’s own template has, but up to 63 carry over, not 30. The Act asks for 240 days’ work in a calendar year, and gives the leave in the next. Holidays in it aren’t charged.",
    sickness:
      "7 days a calendar year on full pay, whole at its start and lost at its end.",
  },
  sources: [
    {
      url: "https://nlcbharat.org/wp-content/uploads/2024/04/5-The-Gujarat-Shops-and-Establishments-Regulation-of-Employment-and-Conditions-of-Service-Act-2019.pdf",
      what: "Gujarat Shops and Establishments Act 2019, ss.1 to 3, 18: NLC Bharat’s copy of the gazette",
      kind: "statute",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/bills_states/gujarat/2026/Bill1of2026GJ.pdf",
      what: "The Bill of 2026 that raises 10 workers to 20",
      kind: "official",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/gujarat/2026/Act13of2026GJ.pdf",
      what: "Act 13 of 2026, which leaves its leave as it was",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.khaitanco.com/sites/default/files/2026-03/ERGO%20-%20Gujarat%20SE%20Amendment%20Act%202026%20-%2016%20March%202026.pdf",
      what: "A law firm: the amendment of 2026 was made, with effect from 16 December 2025",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.khaitanco.com/sites/default/files/2019-08/Khaitan%20&%20Co%20Ergo-Update-10May19.pdf",
      what: "The same firm: the Act took effect on 1 May 2019",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    earnedByDaysWorked(20, 15),
    casualLeave(7),
    "The Act covers establishments of 20 or more workers, professional firms among them. It leaves out managers and supervisors, by who counts as a worker, government offices, factories and work that’s by its nature intermittent.",
    smallerEmployers,
    replacesSickness,
    yearsDaysCut("Sickness"),
    "The amendment of 2026 was read as a Bill, with commentary that it passed: the Act as made couldn’t be opened.",
    nothingElse,
  ],
  forEachWorker: [giveCasualLeave(7), leavesWithDays("Sickness")],
};
