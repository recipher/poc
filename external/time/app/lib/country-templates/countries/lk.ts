import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Sri Lanka’s statutory minimum, for shops and offices. */
export const sriLanka: CountryTemplate = {
  country: "LK",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: { day: 1, month: 1 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 14,
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "seven-days",
              length: { amount: 7, unit: "days" },
            },
          ],
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 7,
          proRate: false,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 84,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 3, closes: { count: 26, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "14 days, at least 7 of them in a row (s.6). The Act says only “days”: they’re Working days here, which never give less. Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "Casual leave: 7 days a year for illness, private business or another good reason (s.6). The Act says only “days”: they’re Working days here, which never give less.",
    maternity:
      "14 days before the birth and 70 after it, on top of Holidays and weekly days off (ss.18B and 18H).",
  },
  sources: [
    {
      url: "https://www.srilankalaw.lk/shop-and-office-employees-regulation-of-employment-and-remuneration-act/",
      what: "Shop and Office Employees Act, consolidated: ss.5, 6, 18B and 18H",
      kind: "statute",
      checked,
    },
    {
      url: "https://wageindicator.org/en-lk/work-in-sri-lanka/labour-law/annual-leave-and-holidays",
      what: "The second year’s leave by joining quarter, and up to 21 days in other trades",
      kind: "secondary",
      checked,
    },
    {
      url: "https://conventuslaw.com/report/holiday-entitlements-under-the-sri-lankan-labour/",
      what: "How maternity days are counted",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave is earned in one year and taken in the next. The second year’s is 14, 10, 7 or 4 days by the quarter somebody joined. Here a joiner has a share at once and 14 from the first 1 January, sooner and never less.",
    "Trades under a Wages Board, and factories, have their own rules, with up to 21 days in some. They aren’t here.",
    "In the first year casual leave is a day for every 2 months. Here all 7 come at the start.",
    "Annual leave from the second calendar year was earned in the year before it. Time still cuts it to a share for someone who leaves part-way through a Leave year.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Has used casual or sick leave since 1 January by the anniversary of their Start date: add those days back to their Sickness on that day with an Adjustment, as the law’s year starts again then.",
    "Has no live birth: put in that day as the Arrival’s date, so that the Window runs from it. She has 42 days of the 84 Time shows.",
    "Works in a trade under a Wages Board: check its order, and add any more it gives with an Adjustment.",
    "Leaves part-way through a Leave year, after the one they started in: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
