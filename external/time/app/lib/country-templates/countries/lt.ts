import { cutForPartTimers } from "../part-timers.ts";
import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const lithuania: CountryTemplate = {
  country: "LT",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { from: "startDate", months: 0 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 20,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 120, allowance: 23 },
              { months: 180, allowance: 24 },
              { months: 240, allowance: 25 },
              { months: 300, allowance: 26 },
              { months: 360, allowance: 27 },
              { months: 420, allowance: 28 },
              { months: 480, allowance: 29 },
            ],
          },
          proRate: true,
          scalesUp: true,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 48 }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "ten-days",
              length: { amount: 10, unit: "days" },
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
          allowance: 126,
          allowanceForSeveral: 140,
          window: {
            opensWeeksBefore: 10,
            closes: { count: 20, unit: "weeks" },
          },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 30,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
          mostBlocks: 2,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "calendarDays",
          proRate: false,
          gives: { allowance: 5, deadline: null, mostBlocks: null },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "calendarDays",
          proRate: false,
          gives: { allowance: 3, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "20 days on a five-day week and 24 on a six-day week. 3 more after 10 years with one employer, then one for every 5 years more.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "70 days before the birth and 56 after, 70 after for more than one child, given in full whatever the date of the birth.",
    paternity: "In two parts at most, before the child is one.",
    bereavement: "Up to 5 days, unpaid, for a relative’s funeral.",
    marriage: "Up to 3 days, unpaid.",
  },
  sources: [
    {
      url: "https://www.infolex.lt/ta/368200",
      what: "Labour Code, consolidated with changes in force 1 November 2026: arts 126 to 138",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.infolex.lt/ta/429245",
      what: "Government Resolution 496 of 2017 on extra leave: 3 days after 10 years and one for every 5 more",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Expectant mothers, and fathers around the birth, may take leave before 6 months’ work. Time warns, and an approver can still approve it.",
    "Unused leave lapses 3 years after the end of the calendar year it was earned in. Here it lasts 4 years from the end of the working year, never less.",
    "Parents’ extra rest days, by the number of their children, aren’t in this Policy. Give them a Type of their own.",
    "Other unpaid leave the employer must give, such as 14 days to a parent of a child under 14, isn’t in this Policy.",
  ],
  forEachWorker: [
    `Is under 18, has a disability, or is the only parent of a child under 14 or of a disabled child under 18: add 5 days of Annual leave with a Yearly addition. On a six-day week Time makes them 6. For someone under 18, its last Leave year is the one in which they turn 18. For a parent, it’s the one in which the last of their children turns 14, or 18 if disabled. ${cutForPartTimers}`,
    "Has complications at the birth of one child: add 14 days to their Maternity leave with an Adjustment.",
  ],
};
