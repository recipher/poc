import {
  alsoLongIllness,
  daysAYear,
  everywhere,
  federallyRegulated,
  needsLongIllnessLeave,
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

const government = "https://www.princeedwardisland.ca";

/** What Prince Edward Island's law gives. */
export const princeEdwardIsland: RegionTemplate = {
  country: "CA",
  region: "CA-PE",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: vacation(10, [{ months: 60, allowance: 15 }]),
      // 4 unpaid days, and 1 paid in the second year, 2 in the third and 3
      // from the fourth.
      sickness: daysAYear(
        4,
        { length: 30, unit: "days" },
        {
          steps: [
            { months: 12, allowance: 5 },
            { months: 24, allowance: 6 },
            { months: 36, allowance: 7 },
          ],
        },
      ),
      // 17 weeks of pregnancy leave and 61 of parental leave: the most
      // together is 78.
      maternity: weeksForAChild(78, 13, { count: 78, unit: "weeks" }),
      paternity: weeksForAChild(62, 0, { count: 78, unit: "weeks" }),
      bereavement: byCase("days", [
        { name: "Death in the immediate family", allowance: 3 },
        { name: "Loss of a pregnancy", allowance: 3 },
        {
          name: "Death of another family member",
          allowance: 3,
          mostBlocks: 1,
        },
      ]),
      marriage: "none",
    },
  },
  about: {
    annual:
      "2 weeks after each year, 3 from five years’ service, taken within 4 months.",
    sickness:
      "4 unpaid days a year after 30 days’ employment, and paid days beside them: 1 in the second year, 2 in the third and 3 from the fourth. Time counts them as one amount.",
    maternity:
      "17 weeks of pregnancy leave, from 13 weeks before the due date, then parental leave straight after, 78 together. Unpaid.",
    paternity:
      "Parental leave for any other parent, adopters too: 62 weeks, within 78 weeks of the birth or placement. Unpaid.",
    bereavement:
      "For immediate family or the loss of a pregnancy, 1 paid day and 2 unpaid. For another family member, 3 unpaid days together.",
  },
  sources: [
    {
      url: `${government}/sites/default/files/b281/E-6.3-Employment%20Standards%20Act.pdf`,
      what: "Employment Standards Act, in force from 30 June 2026: sections 30, 43, 45 to 48 and 52",
      kind: "statute",
      checked,
    },
    {
      url: `${government}/en/information/workforce-and-advanced-learning/changes-to-the-employment-standards-act`,
      what: "The government on what the new Act changed",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    alsoLongIllness,
    ...everywhere,
    vacationCut,
    yearsDaysCut("Sickness"),
    "All of a child’s parents have 78 weeks of pregnancy and parental leave between them. Here a mother has 78 and another parent 62.",
    "Pregnancy and parental leave are for those employed 20 weeks in the last year. Here everyone has them.",
    "Leave for a child’s death through crime, family leave and the Act’s other leave aren’t in this Policy.",
  ],
  forEachWorker: [
    federallyRegulated("Prince Edward Island"),
    leavesWithVacation,
    leavesWithDays("Sickness"),
    needsLongIllnessLeave("in 12 months, after 90 days’ employment"),
    "Has a child whose health needs more care: add up to 5 weeks to the leave they’re on with an Adjustment, which also closes its Window 5 weeks later.",
  ],
};
