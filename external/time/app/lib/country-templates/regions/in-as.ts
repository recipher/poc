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

/** What Assam’s law adds to India’s. */
export const assam: RegionTemplate = {
  country: "IN",
  region: "IN-AS",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(15, 45, { byDaysWorked: true }),
      sickness: sickLeave(7),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "A day for every 20 worked, as India’s own template has, once they’ve worked 90 days in six months, and up to 45 carry over, not 30. Holidays in it aren’t charged.",
    sickness:
      "7 days a calendar year on full pay, whole at its start and lost at its end.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/assam/2025/Act3of2025AS.pdf",
      what: "Assam Shops and Establishments Act 2022, ss.1 to 3, 7, 17, with Acts VII and XVII of 2026: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.sgcms.com/regulatory-updates/assam-shops-and-establishments-amendment-act-2026/",
      what: "A compliance firm on the amendment of September 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    earnedByDaysWorked(20, 15),
    casualLeave(8),
    "The Act covers shops and establishments of any size, managers among them since September 2026. It leaves out government offices, the Reserve Bank and the employer’s family. From employers of 10 or more, Annual leave seems to come from the Occupational Safety Code instead, which India’s own template holds.",
    replacesSickness,
    yearsDaysCut("Sickness"),
    "That the Code gives Annual leave from 10 employees is our reading of the Act, which doesn’t say so of leave outright.",
    nothingElse,
  ],
  forEachWorker: [giveCasualLeave(8), leavesWithDays("Sickness")],
};
