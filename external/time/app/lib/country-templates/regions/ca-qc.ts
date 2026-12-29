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
} from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

const educaloi = "https://educaloi.qc.ca/en/capsules";

/** What Quebec's law gives. */
export const quebec: RegionTemplate = {
  country: "CA",
  region: "CA-QC",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      // The law earns it to each 30 April, so a joiner may have some within
      // months. From the first day, nobody waits longer than that.
      annual: vacation(10, [{ months: 36, allowance: 15 }], {
        fromTheStart: true,
      }),
      // 26 weeks in 12 months, for someone on five days a week.
      sickness: daysAYear(130, "none"),
      // 18 weeks of maternity leave and 65 of parental leave.
      maternity: weeksForAChild(83, 16, { count: 85, unit: "weeks" }),
      // 5 weeks of paternity leave, 65 of parental leave, and the 5 days for
      // a birth or adoption.
      paternity: weeksForAChild(71, 0, { count: 85, unit: "weeks" }),
      bereavement: byCase("days", [
        { name: "Death in the immediate family", allowance: 5 },
        { name: "Death of another relative", allowance: 1 },
        { name: "End of a pregnancy from the 20th week", allowance: 5 },
      ]),
      marriage: byCase("days", [
        { name: "The Worker’s own wedding or civil union", allowance: 1 },
        {
          name: "The wedding or civil union of a close relative",
          allowance: 1,
        },
      ]),
    },
  },
  about: {
    annual:
      "A day for each month in the first year, up to 2 weeks, then 2 weeks, and 3 from three years’ service. Unless the employer sets another, the law’s year runs from May to April, and each year’s vacation is taken in the next. Here a Worker has each Leave year’s from its first day, so nobody has it later, though a joiner may take it before it’s earned.",
    sickness:
      "Up to 26 weeks in 12 months for illness, an accident, organ donation or violence, here 130 days. After three months’ service the first 2 days a year are paid, shared with absences to care for family.",
    maternity:
      "18 weeks of maternity leave, from 16 weeks before the due date to 20 after the birth, then 65 of parental leave, over within 85 weeks of it. Unpaid by the employer.",
    paternity:
      "For a parent who didn’t give birth, or who adopts: 5 weeks within 78 weeks of the birth or the child’s coming, then 65 of parental leave within 85. A week more is for the 5 days, 2 of them paid, that the law gives within 15 days.",
    bereavement:
      "5 days, 2 of them paid, for a child, partner, partner’s child, parent or sibling. 1 unpaid day for a grandparent, grandchild, child’s partner, or partner’s parent or sibling. The end of a pregnancy gives 5 to both parents, 2 of them paid.",
    marriage:
      "The day itself: paid for the Worker’s own, unpaid for that of a child, parent, sibling or partner’s child.",
  },
  sources: [
    {
      url: `${educaloi}/annual-vacation/`,
      what: "Éducaloi, a public legal information body, on vacation: the year to 30 April, and 2 and 3 weeks",
      kind: "secondary",
      checked,
    },
    {
      url: `${educaloi}/welcoming-a-child-how-much-leave-can-you-take/`,
      what: "Éducaloi on maternity, paternity and parental leave, and when each must end",
      kind: "secondary",
      checked,
    },
    {
      url: `${educaloi}/time-off-work-for-health-reasons/`,
      what: "Éducaloi on 26 weeks of sick leave, 104 more after a crime, and the paid days",
      kind: "secondary",
      checked,
    },
    {
      url: `${educaloi}/time-off-work-for-personal-and-family-reasons/`,
      what: "Éducaloi on leave for deaths, weddings, births and family care",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.nortonrosefulbright.com/en-ca/insights/publications/2023/03/labour-and-employment-law",
      what: "A law firm on the Act respecting labour standards, March 2023: every leave here, by section",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.quebec.ca/nouvelles/actualites/details/conciliation-travail-et-vie-personnelle-le-gouvernement-souhaite-accorder-une-troisieme-semaine-de-vacances-aux-travailleuses-et-aux-travailleurs-du-quebec-73487",
      what: "The government on Bill 5, tabled on 11 December 2026: what the law gives now, and 3 weeks after a year from 31 December 2027",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave is earned from May to April and taken in the next year. Here a Worker has each Leave year’s from its first day, sooner than the law asks.",
    ...everywhere,
    yearsDaysCut("Sickness"),
    "Neither the Act respecting labour standards nor the labour standards board’s pages could be opened. All but the amounts of vacation rests on others’ summaries, so check it before adopting it.",
    "Bill 5 would give 3 weeks’ vacation after one year, not three, from 31 December 2027. It was tabled on 11 December 2026 and wasn’t found to have passed, so it isn’t here.",
    "Caring for a relative, 10 days a year for family obligations, and the Act’s other leave aren’t in this Policy.",
  ],
  forEachWorker: [
    `${federallyRegulated("Quebec")} Marriage leave still reaches them, though the Code gives none.`,
    leavesWithDays("Sickness"),
    "Has one to three years’ service and asks for the third week of vacation the law lets them add unpaid: add 5 days of Annual leave with an Adjustment.",
    "Works more than five days a week: add 26 days of Sickness each Leave year with an Adjustment for each day over five.",
    "Is ill or injured through a crime: the law gives 104 weeks more, so add to their Sickness with an Adjustment each Leave year.",
    "Loses a child under 18, or a partner, parent or grown child to suicide: record up to 104 weeks under a Type of its own, counted per Occasion in weeks. So too for a child who disappears.",
  ],
};
