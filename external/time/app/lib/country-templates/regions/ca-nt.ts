import {
  daysAYear,
  everywhere,
  federallyRegulated,
  vacation,
} from "../provincial-settings.ts";
import {
  byCase,
  weeksForAChild,
  yearsDaysCut,
  leavesWithDays,
  vacationCut,
  leavesWithVacation,
} from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What the Northwest Territories' law gives. */
export const northwestTerritories: RegionTemplate = {
  country: "CA",
  region: "CA-NT",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: vacation(10, [{ months: 60, allowance: 15 }]),
      sickness: daysAYear(5, "none"),
      // 17 weeks of pregnancy leave and 61 of parental leave. The Window is
      // the 86 weeks two parents have: one alone has 78.
      maternity: weeksForAChild(78, 17, { count: 86, unit: "weeks" }),
      paternity: weeksForAChild(61, 0, { count: 86, unit: "weeks" }),
      bereavement: byCase("days", [
        { name: "Funeral or memorial in the Worker’s community", allowance: 3 },
        { name: "Funeral or memorial elsewhere", allowance: 7 },
      ]),
      marriage: "none",
    },
  },
  about: {
    annual:
      "2 weeks after each year, 3 from five years’ service, taken within 6 months.",
    sickness: "5 unpaid days in 12 months.",
    maternity:
      "17 weeks of pregnancy leave, from 17 weeks before the due date, then 61 of parental leave straight after, 78 together. Unpaid.",
    paternity:
      "Parental leave for any other parent, adopters too: 61 weeks. Unpaid.",
    bereavement:
      "Unpaid, to go to a family member’s funeral or memorial service.",
  },
  sources: [
    {
      url: "https://gnwt.ca/education-training-and-employment/employment-standards/nwt-employment-standards",
      what: "The government on vacation, sick, pregnancy, parental and bereavement leave",
      kind: "official",
      checked,
    },
    {
      url: "https://vacationtracker.io/leave-laws/canada/northwest-territories/",
      what: "A vendor on when pregnancy and parental leave may be taken",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    ...everywhere,
    vacationCut,
    yearsDaysCut("Sickness"),
    "The Employment Standards Act itself couldn’t be opened, only the government’s page on it.",
    "The page says 3 weeks’ vacation come after five completed years, and also after the sixth. This gives them after five, the more generous.",
    "The page says parental leave is taken in the child’s first year, which 61 weeks after pregnancy leave don’t fit. A vendor gives 78 weeks for one parent, or 86 where two take it, and the Window here is 86.",
    "Two parents share 69 weeks of parental leave. Here each has 61.",
    "Pregnancy and parental leave are for those employed 12 months. Here everyone has them.",
    "No long leave for the Worker’s own illness was found. Leave to care for a relative and the Act’s other leave aren’t in this Policy.",
  ],
  forEachWorker: [
    federallyRegulated("the Northwest Territories"),
    leavesWithVacation,
    leavesWithDays("Sickness"),
    "Gives birth after the due date: add the weeks between, up to 6, to their Maternity leave with an Adjustment.",
  ],
};
