import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const egypt: CountryTemplate = {
  country: "EG",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { from: "startDate", months: 0 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: 7,
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 15,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 12, allowance: 21 },
              { months: 120, allowance: 30 },
            ],
          },
          proRate: false,
          wholeFirstYear: false,
          wholeLastYearFrom: "second",
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "six-days",
              length: { amount: 6, unit: "days" },
            },
            {
              kind: "total",
              id: "fifteen-days",
              length: { amount: 15, unit: "days" },
            },
          ],
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: { per: "none", unit: "days" },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 123,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 14,
            closes: { count: 19, unit: "weeks" },
          },
          mostBlocks: 1,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 1,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "15 days in the first year, to take after 6 months, 21 from the second and 30 after 10 years’ service (art. 124). Up to 7 of them may be casual leave, for something unforeseen, at most 2 at a time (art. 128). It’s often entered afterwards, so Time takes it up to 7 days late.",
    sickness:
      "Recorded and not counted: the medical authority sets how long it lasts (art. 131). Social insurance limits the pay, not the leave.",
    maternity:
      "Four months, before and after the birth together, at least 45 days of them after it (art. 54). 123 days is the most four months can hold. The Window opens early enough for a baby who comes late.",
    paternity:
      "The day of the birth, on top of Annual leave (art. 128). The Window stays open for a week, for a birth on a day off or late at night.",
  },
  sources: [
    {
      url: "https://www.aldhshan.com/2025/03/12-1996.html",
      what: "The Child Law, Law 12 of 1996 as changed by Law 126 of 2008, an unofficial copy in Arabic: arts. 65 bis and 70",
      kind: "secondary",
      checked,
    },
    {
      url: "https://manshurat.org/content/qnwn-lml-ljdyd-rqm-14-lsn-2025",
      what: "Law 14 of 2025, the Official Gazette of 3 May 2025 in Arabic, on a legal library’s site: arts. 54 to 57, 117, 120, 124 to 133, and when it starts",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.vetogate.com/5622278",
      what: "The minister’s Decision 49 of 2026: the work and remote areas that give 7 more days",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Child Law still gives a mother three months after the birth (art. 70), where the labour law asks for at least 45 days after it. No repeal was found. A mother who takes more than a month before the birth may be owed more: add it to her Maternity leave with an Adjustment.",
    "The law gives maternity leave, and the day of a birth for a father, at most 3 times in a Worker’s service. Time gives them for each Arrival.",
    "The employer must settle unused Annual leave, in days or in pay, at least every 3 years (art. 125). Here it carries over for good, so that none is lost.",
    "Someone who leaves in their first 6 months is due no Annual leave, and later in the first year a share by the time worked. From the second year the law names no share, so here a leaver has the whole year’s.",
    "In industrial establishments under Law 15 of 2017, sick leave is up to 12 months in every 3 years: 3 on full pay, 6 on 85% and 3 on 75% (art. 131). Time doesn’t count it.",
    "The law names no leave for a marriage or a death. Casual leave, out of Annual leave, can cover them.",
    "The jobs and areas that give 7 more days come from press reports of Decision 49 of 2026, not its text.",
    "The state’s own employees and domestic workers aren’t under this law.",
    "Paid leave for exam days, and up to 2 years’ unpaid childcare leave for mothers where 50 or more work, aren’t here: give each a Type of its own (arts. 126 and 57).",
  ],
  forEachWorker: [
    "Is under 18: add 7 days of Annual leave with a Yearly addition (Child Law, art. 65 bis). Its last Leave year is the one in which they turn 18. The law doesn’t let their leave be split or put off.",
    "Worked for other employers before: set their Service date earlier by those years, as the 10 years count service with any employer. They may then have 21 days in the first year, more than the law asks.",
    "Is over 50, with less than 10 years’ service: add 9 days of Annual leave with a Yearly addition, from the Leave year in which they turn 50 to the one before they reach 10 years. If that takes in a Leave year of 15 days, make it 15 for that one.",
    "Has a disability or dwarfism: they’re due 45 days. Add 30 days of Annual leave with a Yearly addition for a Leave year of 15 days, another of 24 for those of 21, and another of 15 from the one that gives 30. The law doesn’t let their leave be split or put off.",
    "Works in a hazardous or unhealthy job, or a remote area, on the minister’s list: add 7 days of Annual leave with a Yearly addition.",
    "Has her baby after the expected date: she keeps at least 45 days after the birth. Add any days she’s short of with an Adjustment to her Maternity leave.",
    "Goes on Hajj or visits Jerusalem: the law gives a paid month after 5 years’ service, once. Record it under a Type of its own.",
  ],
};
