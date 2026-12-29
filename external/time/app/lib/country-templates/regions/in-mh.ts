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

/** What Maharashtra’s law adds to India’s. */
export const maharashtra: RegionTemplate = {
  country: "IN",
  region: "IN-MH",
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
      "A day for every 20 worked, as India’s own template has, but up to 45 carry over, not 30. The Act asks for 240 days’ work in a calendar year, and gives the leave in the next. Holidays in it aren’t charged. The Act also speaks of 5 days for every 60 worked, after three months in a year, without saying how the two fit.",
  },
  sources: [
    {
      url: "https://cdnbbsr.s3waas.gov.in/s36a4cbdaedcbda0fa8ddc7ea32073c475/uploads/2026/02/20260227837526443.pdf",
      what: "Maharashtra Shops and Establishments Act 2017, ss.1, 3, 18, as on 31 December 2025, on a government site",
      kind: "statute",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/bills_states/maharashtra/2025/Ord8of2025MH.pdf",
      what: "Ordinance VIII of 2025: 20 workers. PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://prsindia.org/files/bills_acts/bills_states/maharashtra/2025/Bill89of2025MH.pdf",
      what: "The Bill to replace it",
      kind: "official",
      checked,
    },
    {
      url: "https://themeridian.pro/guide-shop-establishment-registration-maharashtra",
      what: "A guide of November 2026: no sign that the Bill became an Act",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    earnedByDaysWorked(20, 15),
    casualLeave(8),
    "The Act covers establishments of 10 or more workers, or of 20 or more: an Ordinance raised it from 1 October 2025, and no Act to replace the Ordinance was found. It leaves out managers, supervisors and confidential staff, care homes, most schools and work that’s by its nature intermittent.",
    smallerEmployers,
    "The Act gives no sick leave.",
    nothingElse,
  ],
  forEachWorker: [
    giveCasualLeave(8, ", credited each quarter"),
    "Has been employed at least three months in the year: the Act may give up to 5 days for each 60 worked in it, which can come to more than 15. Whether it does wasn’t settled, so take advice, and add what’s missing with an Adjustment.",
  ],
};
