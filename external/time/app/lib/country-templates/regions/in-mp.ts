import {
  casualLeave,
  earnedLeave,
  giveCasualLeave,
  givenAfter,
  nothingElse,
} from "../indian-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Madhya Pradesh’s law adds to India’s. */
export const madhyaPradesh: RegionTemplate = {
  country: "IN",
  region: "IN-MP",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(31, 93, {
        byDaysWorked: false,
        unit: "calendarDays",
      }),
      sickness: "none",
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "One month a year, which counts the weekly days off in it, so it’s 31 calendar days here, the longest a month can be. The Act lets three months build up in all. Here that much carries over, and the year’s month comes on top.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/madhya-pradesh/1958/1958MP25.pdf",
      what: "Madhya Pradesh Shops and Establishments Act 1958, ss.3, 26, with amendments to Act 25 of 2025: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://saralpaypack.com/wp-content/uploads/2023/08/the_madhya_pradesh_shops__establishments_act_1958.pdf",
      what: "The same: Saral PayPack’s copy, with 3 months",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.casemine.com/act/in/5a9ccd304a9326534781292d",
      what: "The same: Casemine’s copy, with 6 months",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    givenAfter("12 months’ employment"),
    casualLeave(14),
    "The Act covers shops and commercial establishments of any size, where it applies. It leaves out managers declared as such, confidential staff up to a tenth of employees or three, care homes, delivery and work that’s by its nature intermittent.",
    "Annual leave is in calendar days here, where India’s own template counts Working days. A Balance already there is converted when this Policy is added.",
    "The copies of the Act differ on how much leave may build up: two say 3 months, one of them blotted, and one says 6. It’s 3 here.",
    "The Act gives no sick leave.",
    nothingElse,
  ],
  forEachWorker: [giveCasualLeave(14)],
};
