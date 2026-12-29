import {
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
} from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

const legislature = "https://www.legnb.ca/content/house_business";
const businesses = "https://www.cfib-fcei.ca/en/tools-resources";

/** What New Brunswick's law gives. */
export const newBrunswick: RegionTemplate = {
  country: "CA",
  region: "CA-NB",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      // The law earns it to each 30 June, so a joiner may have some within
      // months. From the first day, nobody waits longer than that.
      annual: vacation(10, [{ months: 96, allowance: 15 }], {
        fromTheStart: true,
      }),
      sickness: daysAYear(5, { length: 90, unit: "days" }),
      // 17 weeks of maternity leave and 61 of child care leave: the most
      // together is 78. When it must be over by wasn't found, so the Window
      // holds leave begun as late as 78 weeks after.
      maternity: weeksForAChild(78, 13, { count: 139, unit: "weeks" }),
      paternity: weeksForAChild(62, 0, { count: 140, unit: "weeks" }),
      bereavement: byCase("days", [
        { name: "Death in the family", allowance: 5, mostBlocks: 1 },
      ]),
      marriage: "none",
    },
  },
  about: {
    annual:
      "A day for each month worked, up to 2 weeks a year, and from eight years’ service 1¼ days, up to 3 weeks. The law counts from July to June and gives each year’s by the end of October after it. Here a Worker has each Leave year’s from its first day, so nobody has it later, though a joiner may take it before it’s earned.",
    sickness:
      "5 unpaid days in 12 months for the Worker’s own illness or injury, after 90 days’ employment.",
    maternity:
      "17 weeks of maternity leave, from 13 weeks before the due date, then child care leave, 78 together. Unpaid.",
    paternity:
      "Child care leave for any other parent, adopters too: 62 weeks. Unpaid.",
    bereavement:
      "Up to 5 consecutive unpaid days for each death, begun no later than the day of the funeral.",
  },
  sources: [
    {
      url: "https://bac-lac.wayback.archive-it.org/web/20061028234604/http://www.gnb.ca/0308/FactSheets/06.pdf",
      what: "The government’s fact sheet on vacation, June 2006, from an archive: how it’s earned, and the year to 30 June",
      kind: "official",
      checked,
    },
    {
      url: `${businesses}/new-brunswick-vacation`,
      what: "An employers’ federation on vacation, May 2021: the same amounts",
      kind: "secondary",
      checked,
    },
    {
      url: `${businesses}/providing-paid-and-unpaid-leave-work-new-brunswick`,
      what: "The same federation on sick, bereavement, maternity and other leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://vacationtracker.io/leave-laws/canada/new-brunswick/",
      what: "A vendor on New Brunswick’s leave",
      kind: "secondary",
      checked,
    },
    {
      url: `${legislature}/58/4/bills/Bill-44.pdf`,
      what: "Bill 44 of 2018: maternity leave from 13 weeks before, 62 weeks of child care leave, and 78 together",
      kind: "official",
      checked,
    },
    {
      url: `${legislature}/61/2/bills/Bill-26.pdf`,
      what: "Bill 26 of 2026, as introduced: 27 weeks’ leave for a serious illness, beside the 5 days",
      kind: "official",
      checked,
    },
    {
      url: "https://www.littler.com/news-analysis/asap/new-brunswick-canada-introduces-new-pay-transparency-and-long-term-leave",
      what: "A law firm on Bill 26, in force from 12 June 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave is earned from July to June and given by the end of October after it. Here a Worker has each Leave year’s from its first day, sooner than the law asks.",
    ...everywhere,
    yearsDaysCut("Sickness"),
    "Neither the Employment Standards Act nor the government’s present pages could be opened. This rests on an old fact sheet, bills as introduced and others’ summaries, so check it before adopting it.",
    "Some summaries say the 27 weeks took the place of the 5 days of sick leave. The bill as introduced doesn’t, so the 5 days are here.",
    "Parents share the 62 weeks of child care leave. Here each has them.",
    "Leave for a child’s death through crime and the Act’s other leave aren’t in this Policy.",
  ],
  forEachWorker: [
    federallyRegulated("New Brunswick"),
    leavesWithDays("Sickness"),
    needsLongIllnessLeave("in any 52, after 90 days’ employment"),
  ],
};
