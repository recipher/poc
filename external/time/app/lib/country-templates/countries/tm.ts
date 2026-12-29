import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Turkmenistan’s statutory minimum. */
export const turkmenistan: CountryTemplate = {
  country: "TM",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: {
      from: "startDate",
      months: 0,
    },
    holidays: {
      kind: "fixed",
    },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "calendarDays",
          dayCount: {
            days: "exceptHolidays",
          },
          allowance: 30,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 11,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [
              {
                cap: "unlimited",
                expiryMonths: 24,
              },
            ],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "none",
          unit: "days",
        },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 112,
          allowanceForSeveral: 152,
          window: {
            opensWeeksBefore: 8,
            closes: {
              count: 22,
              unit: "weeks",
            },
          },
          mostBlocks: 1,
        },
      },
      paternity: "none",
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "calendarDays",
          proRate: false,
          gives: {
            allowance: 10,
            deadline: null,
            mostBlocks: 1,
          },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "calendarDays",
          proRate: false,
          gives: {
            cases: [
              {
                name: "Their own marriage",
                allowance: 10,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Marriage of their child",
                allowance: 10,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Marriage of a close relative with no parents",
                allowance: 10,
                deadline: null,
                mostBlocks: 1,
              },
            ],
          },
        },
      },
    },
  },
  about: {
    annual:
      "After 11 months in the first year. Leave put off may be used for two years.",
    sickness:
      "Recorded and not counted: no limit on the leave was found in the law.",
    maternity: "56 days before the birth and 56 after, 96 after for twins.",
    bereavement:
      "For two of the close relatives of whoever died: a partner, parent, child, grandparent, grandchild, brother, sister, or a son’s or daughter’s partner.",
    marriage: "5 of the days before the wedding.",
  },
  sources: [
    {
      url: "https://prg.kz/m/amp/document/31348675/5/970000",
      what: "Labour Code in Russian, as of 22 November 2025: arts. 85 to 106",
      kind: "statute",
      checked,
    },
    {
      url: "https://gratanet.com/publications/gils-employment-law-turkmenistan",
      what: "Maternity leave: 56 and 56 days, 16 more for a complicated birth and 40 for twins",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Code leaves the length of maternity leave to other rules, which weren’t opened. A law firm’s guide gives it.",
    "Up to 10 days a year unpaid for a good reason, and leave to care for a child until they’re 3, aren’t in this Policy.",
  ],
  forEachWorker: [
    "Teaches or runs a school, is disabled, or is a scientist with a doctorate: add 15 days of Annual leave each Leave year with an Adjustment. For a scientist with a candidate’s degree, add 6.",
    "Is 62 or over: add 3 days of Annual leave each Leave year with an Adjustment.",
    "Has a complicated birth: add 16 days to their Maternity leave with an Adjustment, for 128 in all.",
    "Has their baby after the due date: add the days it was late to their Maternity leave with an Adjustment.",
    "Works in harmful or special conditions: look up the additional leave for their job and add it to Annual leave with an Adjustment.",
  ],
};
