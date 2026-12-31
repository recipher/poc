import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const russia: CountryTemplate = {
  country: "RU",
  version: 3,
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
          unit: "calendarDays",
          dayCount: { days: "exceptHolidays" },
          allowance: 28,
          wholeFirstYear: false,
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
              id: "two-weeks",
              length: { amount: 2, unit: "weeks" },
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
          allowance: 140,
          allowanceForSeveral: 194,
          window: {
            opensWeeksBefore: 12,
            closes: { count: 28, unit: "weeks" },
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
          allowance: 5,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 6, unit: "months" } },
          mostBlocks: null,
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
          gives: { allowance: 5, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "Holidays aren’t counted. The whole year’s leave after 6 months’ work. Unused days are kept for good.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "70 days before the birth and 70 after, 84 and 110 for more than one child, given in full whatever the date of the birth.",
    paternity:
      "Up to 5 days, unpaid, for the birth of a child. The law names no last date: here it’s 6 months.",
    bereavement: "Up to 5 days, unpaid, for a close relative.",
    marriage: "Up to 5 days, unpaid.",
  },
  sources: [
    {
      url: "https://www.zakonrf.info/tk/115/",
      what: "Labour Code: art 115, 28 days, and 30 for a disabled Worker",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.zakonrf.info/tk/120/",
      what: "Labour Code: art 120, Holidays not counted",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.zakonrf.info/tk/122/",
      what: "Labour Code: art 122, 6 months",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.zakonrf.info/tk/124/",
      what: "Labour Code: art 124, leave moved to the next year",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.zakonrf.info/tk/125/",
      what: "Labour Code: art 125, one part of 14 days",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.zakonrf.info/tk/127/",
      what: "Labour Code: art 127, unused leave on dismissal",
      kind: "statute",
      checked: "2026-12-31",
    },
    {
      url: "https://www.zakonrf.info/tk/128/",
      what: "Labour Code: art 128, unpaid leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.zakonrf.info/tk/255/",
      what: "Labour Code: art 255, maternity",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.zakonrf.info/tk/267/",
      what: "Labour Code: art 267, 31 days under 18",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.zakonrf.info/tk/321/",
      what: "Labour Code: art 321, extra days in the north",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Some Workers, such as those under 18 and expectant mothers, may take leave before 6 months’ work. Time warns, and an approver can still approve it.",
    "Leave must be taken within a year of its working year’s end, but isn’t lost if it isn’t. Here it’s kept for good.",
    "Longer unpaid leave for veterans, working pensioners and disabled Workers isn’t in this Policy. Give it a Type of its own.",
  ],
  forEachWorker: [
    "Has a disability: add 2 days of Annual leave with a Yearly addition.",
    "Is under 18: add 3 days of Annual leave with a Yearly addition. Its last Leave year is the one in which they turn 18.",
    "Works in the Far North: add 24 days of Annual leave with a Yearly addition, or 16 in an area the law treats like it.",
    "Works in another northern area with a regional pay rate, in harmful conditions or on irregular hours: they have more days, which weren’t read for this template. Find them and add them with a Yearly addition.",
    "Has complications at the birth of one child: add 16 days to their Maternity leave with an Adjustment.",
    "Is expecting more than one child: Maternity leave may start 84 days before the due date, which the Window allows.",
  ],
};
