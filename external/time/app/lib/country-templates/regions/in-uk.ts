import {
  casualLeave,
  earnedByDaysWorked,
  earnedLeave,
  giveCasualLeave,
  nothingElse,
  smallerEmployers,
} from "../indian-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Uttarakhand’s law adds to India’s. */
export const uttarakhand: RegionTemplate = {
  country: "IN",
  region: "IN-UK",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(15, 45, { byDaysWorked: true }),
      sickness: "none",
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "A day for every 20 worked, as India’s own template has, but up to 45 carry over, not 30. The Act asks for 240 days’ work in a calendar year, and gives the leave in the next. Holidays in it aren’t charged.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/uttarakhand/2018/Act%203%20of%202018%20UKD.pdf",
      what: "Uttarakhand Shops and Establishments Act 2017, ss.1 to 3, 11, 30: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/uttarakhand/2017/Act3of2017UK.pdf",
      what: "The same with Act 6 of 2026",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    earnedByDaysWorked(20, 15),
    casualLeave(8),
    "The Act covers shops and establishments of 20 or more employees. It leaves out managers, supervisors and confidential staff, government offices, care homes and work that’s by its nature intermittent.",
    smallerEmployers,
    "The section’s heading speaks of medical leave, but the Act gives none.",
    "The notice that started the Act couldn’t be opened. That it’s in force rests on the Act of 2026 that amends it.",
    nothingElse,
  ],
  forEachWorker: [giveCasualLeave(8, ", credited each quarter")],
};
